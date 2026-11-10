package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestTaskLearningExecutionAndIndependentDiagnostic(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	families := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{DevMode: true, JWTSecret: "execution-test-secret-at-least-32-characters", JWTIssuer: "execution-test", JWTAudience: "execution-web", HashPepper: "execution-test-pepper"}, families)
	if err != nil {
		t.Fatal(err)
	}
	handler := NewWithOptions(pool, Options{Auth: authService, Family: families, Student: student.NewService(pool, families)})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("execution-%d@example.test", time.Now().UnixNano()))
	created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{"displayName": "Execution test student", "consent": map[string]any{"accepted": true, "policyVersion": "2026-08-16"}}, token, map[string]string{"Idempotency-Key": "execution-student"})
	if created.Code != 201 {
		t.Fatal(created.Body.String())
	}
	var profile struct {
		Data student.StudentDTO `json:"data"`
	}
	decodeRecorderJSON(t, created, &profile)
	studentID := profile.Data.ID
	profilePath := "/api/v1/students/" + studentID + "/profile"
	patch := performJSONRequestWithHeaders(t, handler, http.MethodPatch, profilePath, map[string]any{"expectedVersion": 1, "onboardingStep": 2, "fields": []map[string]any{{"key": "stage", "status": "known", "value": "p6"}}}, token, map[string]string{"Idempotency-Key": "execution-stage"})
	if patch.Code != 200 {
		t.Fatal(patch.Body.String())
	}
	assessments := performJSONRequestWithHeaders(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/assessments", nil, token, nil)
	if assessments.Code != http.StatusOK {
		t.Fatalf("assessment list: %d %s", assessments.Code, assessments.Body.String())
	}
	var assessmentList struct {
		Data []struct {
			ID            string `json:"id"`
			FormKind      string `json:"formKind"`
			QuestionCount int    `json:"questionCount"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, assessments, &assessmentList)
	if len(assessmentList.Data) == 0 || assessmentList.Data[0].FormKind != "stage_check" || assessmentList.Data[0].QuestionCount != 3 {
		t.Fatalf("unexpected assessment forms: %#v", assessmentList.Data)
	}
	formSession := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/learning/sessions", map[string]any{"subject": "mathematics", "sessionType": "stage_check", "formId": assessmentList.Data[0].ID}, token, map[string]string{"Idempotency-Key": "assessment-form-start"})
	if formSession.Code != http.StatusCreated {
		t.Fatalf("assessment session: %d %s", formSession.Code, formSession.Body.String())
	}
	var formSessionPayload struct {
		Data LearningSessionDTO `json:"data"`
	}
	decodeRecorderJSON(t, formSession, &formSessionPayload)
	if formSessionPayload.Data.AssessmentFormID == nil || len(formSessionPayload.Data.Attempts) != 3 {
		t.Fatalf("assessment session did not retain form manifest: %#v", formSessionPayload.Data)
	}
	path := "/api/v1/students/" + studentID + "/learning/sessions"
	standalone := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, map[string]any{"subject": "mathematics", "sessionType": "diagnostic", "limit": 3}, token, map[string]string{"Idempotency-Key": "independent-diagnostic"})
	if standalone.Code != 201 {
		t.Fatalf("diagnostic without goal: %d %s", standalone.Code, standalone.Body.String())
	}
	var session struct {
		Data LearningSessionDTO `json:"data"`
	}
	decodeRecorderJSON(t, standalone, &session)
	if session.Data.GoalID != nil {
		t.Fatal("standalone diagnostic unexpectedly created a goal")
	}
	goal := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/goals", map[string]any{"goalType": "secondary_school", "target": map[string]any{"stage": "secondary"}}, token, map[string]string{"Idempotency-Key": "execution-goal"})
	if goal.Code != 201 {
		t.Fatal(goal.Body.String())
	}
	growth := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/growth/recompute", map[string]any{}, token, map[string]string{"Idempotency-Key": "execution-growth"})
	if growth.Code != 200 {
		t.Fatal(growth.Body.String())
	}
	var result struct {
		Data GrowthDTO `json:"data"`
	}
	decodeRecorderJSON(t, growth, &result)
	var mathTask, profileTask TaskDTO
	for _, task := range result.Data.Tasks {
		if task.Metadata["code"] == "growth.diagnostic.math" {
			mathTask = task
		}
		if task.Metadata["code"] == "growth.diagnostic.profile" {
			profileTask = task
		}
	}
	if mathTask.ID == "" || profileTask.ID == "" {
		t.Fatal("expected execution tasks")
	}
	manual := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/tasks/"+profileTask.ID, map[string]any{"status": "completed", "expectedUpdatedAt": profileTask.UpdatedAt.Format(time.RFC3339Nano)}, token, map[string]string{"Idempotency-Key": "profile-completed"})
	if manual.Code != 200 {
		t.Fatal(manual.Body.String())
	}
	blocked := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/tasks/"+mathTask.ID, map[string]any{"status": "completed", "expectedUpdatedAt": mathTask.UpdatedAt.Format(time.RFC3339Nano)}, token, map[string]string{"Idempotency-Key": "math-manual-complete"})
	if blocked.Code != 422 {
		t.Fatalf("manual learning completion accepted: %d", blocked.Code)
	}
	wrongTask := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, map[string]any{"subject": "mathematics", "sessionType": "diagnostic", "taskId": profileTask.ID}, token, map[string]string{"Idempotency-Key": "wrong-profile-task"})
	if wrongTask.Code != 422 {
		t.Fatalf("profile task bound to math: %d %s", wrongTask.Code, wrongTask.Body.String())
	}
	wrongSubject := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, map[string]any{"subject": "english", "sessionType": "diagnostic", "taskId": mathTask.ID}, token, map[string]string{"Idempotency-Key": "wrong-subject"})
	if wrongSubject.Code != 422 {
		t.Fatalf("wrong subject bound: %d", wrongSubject.Code)
	}
	body := map[string]any{"subject": "mathematics", "sessionType": "diagnostic", "taskId": mathTask.ID, "limit": 3}
	started := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, body, token, map[string]string{"Idempotency-Key": "task-start"})
	if started.Code != 201 {
		t.Fatalf("task start: %s", started.Body.String())
	}
	decodeRecorderJSON(t, started, &session)
	firstID := session.Data.ID
	resumed := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, body, token, map[string]string{"Idempotency-Key": "task-resume-new-key"})
	if resumed.Code != 200 {
		t.Fatal(resumed.Body.String())
	}
	decodeRecorderJSON(t, resumed, &session)
	if firstID != session.Data.ID {
		t.Fatal("resuming task duplicated its session")
	}
	var state string
	if err := pool.QueryRow(ctx, "SELECT status FROM tasks WHERE id=$1::uuid", mathTask.ID).Scan(&state); err != nil || state != "in_progress" {
		t.Fatalf("task not in progress: %s %v", state, err)
	}
	for _, attempt := range session.Data.Attempts {
		saved := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/learning/attempts/"+attempt.ID, map[string]any{"response": map[string]any{"value": 0}}, token, map[string]string{"Idempotency-Key": "answer-" + attempt.ID})
		if saved.Code != 200 {
			t.Fatal(saved.Body.String())
		}
	}
	graded := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/learning/sessions/"+session.Data.ID+"/submit", map[string]any{}, token, map[string]string{"Idempotency-Key": "task-submit"})
	if graded.Code != 200 {
		t.Fatalf("submission: %d %s", graded.Code, graded.Body.String())
	}
	if err := pool.QueryRow(ctx, "SELECT status FROM tasks WHERE id=$1::uuid", mathTask.ID).Scan(&state); err != nil || state != "completed" {
		t.Fatalf("task not completed: %s %v", state, err)
	}
	var wrongCount int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM wrong_answers WHERE student_id=$1::uuid", studentID).Scan(&wrongCount); err != nil {
		t.Fatal(err)
	}
	if wrongCount == 0 {
		t.Fatal("incorrect graded answers did not create wrong-answer records")
	}
	wrongAnswers := performJSONRequestWithHeaders(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/wrong-answers", nil, token, nil)
	if wrongAnswers.Code != http.StatusOK {
		t.Fatalf("wrong-answer library: %d %s", wrongAnswers.Code, wrongAnswers.Body.String())
	}
	var wrongAnswerList struct {
		Data []struct {
			ID        string `json:"id"`
			UpdatedAt string `json:"updatedAt"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, wrongAnswers, &wrongAnswerList)
	if len(wrongAnswerList.Data) == 0 {
		t.Fatal("wrong-answer library returned no records")
	}
	marked := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/wrong-answers/"+wrongAnswerList.Data[0].ID, map[string]any{"state": "explained", "expectedUpdatedAt": wrongAnswerList.Data[0].UpdatedAt}, token, map[string]string{"Idempotency-Key": "wrong-answer-explained"})
	if marked.Code != http.StatusOK {
		t.Fatalf("mark wrong answer explained: %d %s", marked.Code, marked.Body.String())
	}
	closed := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, body, token, map[string]string{"Idempotency-Key": "closed-task-start"})
	if closed.Code != 409 {
		t.Fatalf("completed task restarted: %d", closed.Code)
	}
	outsider := signInIntegrationUser(t, handler, fmt.Sprintf("execution-outsider-%d@example.test", time.Now().UnixNano()))
	denied := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, body, outsider, map[string]string{"Idempotency-Key": "outside-task"})
	if denied.Code != 404 {
		t.Fatalf("cross-family access: %d", denied.Code)
	}
	patch = performJSONRequestWithHeaders(t, handler, http.MethodPatch, profilePath, map[string]any{"expectedVersion": 2, "onboardingStep": 2, "fields": []map[string]any{{"key": "stage", "status": "known", "value": "p5"}}}, token, map[string]string{"Idempotency-Key": "execution-p5"})
	if patch.Code != 200 {
		t.Fatal(patch.Body.String())
	}
	gradeBlocked := performJSONRequestWithHeaders(t, handler, http.MethodPost, path, map[string]any{"subject": "mathematics", "sessionType": "diagnostic"}, token, map[string]string{"Idempotency-Key": "p5-content"})
	if gradeBlocked.Code != 201 {
		t.Fatalf("P5 diagnostic unavailable: %d %s", gradeBlocked.Code, gradeBlocked.Body.String())
	}
	var p5Session struct {
		Data LearningSessionDTO `json:"data"`
	}
	decodeRecorderJSON(t, gradeBlocked, &p5Session)
	var curriculumStage string
	if err := pool.QueryRow(ctx, `SELECT stage FROM curricula WHERE id=$1::uuid`, p5Session.Data.CurriculumID).Scan(&curriculumStage); err != nil || curriculumStage != "p5" {
		t.Fatalf("P5 received wrong curriculum: %s %v", curriculumStage, err)
	}
}
