package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestStudyPlanPrioritiesAndBudget(t *testing.T) {
	now := time.Date(2026, 10, 4, 17, 0, 0, 0, time.UTC)
	plan := buildStudyPlan([]MasterySnapshotDTO{{Subject: "science", NodeKey: "secure", State: "secure", ConfirmedCount: 3}, {Subject: "mathematics", NodeKey: "weak", State: "needs_review", ConfirmedCount: 2}, {Subject: "english", NodeKey: "unseen", State: "unseen"}}, 91, now)
	if plan.Actions[0].NodeKey != "weak" || plan.Actions[1].SessionType != "diagnostic" || plan.AssessedSkills != 2 || plan.ReviewOn != "2026-10-12" {
		t.Fatalf("unexpected plan: %#v", plan)
	}
	total := 0
	for _, action := range plan.Actions {
		total += action.Minutes
	}
	if total != 91 {
		t.Fatal(total)
	}
	empty := buildStudyPlan(nil, 0, now)
	if len(empty.Actions) != 0 || !empty.BudgetAssumed {
		t.Fatal(empty)
	}
}

func TestPhotoValidationAndProviderOutput(t *testing.T) {
	if _, err := validateLearningPhoto([]byte("not an image")); err == nil {
		t.Fatal("invalid image accepted")
	}
	var data bytes.Buffer
	_ = png.Encode(&data, image.NewRGBA(image.Rect(0, 0, 10, 10)))
	mime, err := validateLearningPhoto(data.Bytes())
	if err != nil || mime != "image/png" {
		t.Fatal(mime, err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request map[string]any
		_ = json.NewDecoder(r.Body).Decode(&request)
		if request["stream"] != true {
			t.Error("stream request missing")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"confirmed","items":[{"number":1,"question":"","verdict":"correct","suggestedAnswer":"invented","practice":"invented"}]}`))
	}))
	defer server.Close()
	evaluator := &modelRubricEvaluator{endpoint: server.URL, client: server.Client(), model: "test"}
	result, err := evaluator.gradePhoto(context.Background(), data.Bytes(), mime, "mathematics", "p5", "en-SG")
	if err != nil || result.Status != "pending_review" || result.Items[0].Verdict != "unreadable" || result.Items[0].SuggestedAnswer != "" {
		t.Fatal(result, err)
	}
}

func TestLearningEvidenceMockAndPhotoLifecycle(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	calls := 0
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"items":[{"number":"1","question":"2+2","studentAnswer":"5","suggestedAnswer":"4","verdict":"incorrect","explanation":"Add two pairs.","topic":"Addition","practice":"2+3"}]}`))
	}))
	defer provider.Close()
	t.Setenv("GRADING_MODEL_ENDPOINT", provider.URL)
	t.Setenv("GRADING_MODEL_ROLLOUT_PERCENT", "100")
	families := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{DevMode: true, JWTSecret: "learning-improvements-test-secret-at-least-32", JWTIssuer: "learning-test", JWTAudience: "learning-test", HashPepper: "learning-test"}, families)
	if err != nil {
		t.Fatal(err)
	}
	handler := NewWithOptions(pool, Options{Auth: authService, Family: families, Student: student.NewService(pool, families)})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("learning-improvements-%d@example.test", time.Now().UnixNano()))
	sequence := 0
	request := func(method, path string, body any) *httptest.ResponseRecorder {
		sequence++
		return performJSONRequestWithHeaders(t, handler, method, path, body, token, map[string]string{"Idempotency-Key": fmt.Sprintf("learning-%d", sequence)})
	}
	created := request("POST", "/api/v1/students", map[string]any{"displayName": "Learning test", "consent": map[string]any{"accepted": true, "policyVersion": "2026-08-16"}})
	var child struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, created, &child)
	studentID := child.Data.ID
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM families WHERE id=(SELECT family_id FROM students WHERE id=$1::uuid)`, studentID)
	})
	profile := request("PATCH", "/api/v1/students/"+studentID+"/profile", map[string]any{"expectedVersion": 1, "onboardingStep": 2, "fields": []map[string]any{{"key": "stage", "status": "known", "value": "p6"}}})
	if profile.Code != 200 {
		t.Fatal(profile.Body.String())
	}
	path := "/api/v1/students/" + studentID + "/learning"
	start := func(body map[string]any) LearningSessionDTO {
		t.Helper()
		response := request("POST", path+"/sessions", body)
		if response.Code != 201 {
			t.Fatal(response.Body.String())
		}
		var payload struct {
			Data LearningSessionDTO `json:"data"`
		}
		decodeRecorderJSON(t, response, &payload)
		return payload.Data
	}
	session := start(map[string]any{"subject": "mathematics", "sessionType": "diagnostic", "knowledgeNodeKey": "ratio-word-problem", "limit": 1})
	if session.Attempts[0].Question.ItemType != "mcq" {
		t.Fatal("expected corrected ratio diagnostic")
	}
	answer := request("PATCH", "/api/v1/learning/attempts/"+session.Attempts[0].ID, map[string]any{"response": map[string]any{"value": "B"}})
	if answer.Code != 200 {
		t.Fatal(answer.Body.String())
	}
	result := request("POST", "/api/v1/learning/sessions/"+session.ID+"/submit", map[string]any{})
	if result.Code != 200 {
		t.Fatal(result.Body.String())
	}
	var grade struct {
		Data struct {
			Score float64 `json:"score"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, result, &grade)
	if grade.Data.Score != 1 {
		t.Fatal("corrected answer B was not accepted")
	}
	homeResponse := request("GET", path, nil)
	if homeResponse.Code != 200 {
		t.Fatal(homeResponse.Body.String())
	}
	var home struct {
		Data LearningHomeDTO `json:"data"`
	}
	decodeRecorderJSON(t, homeResponse, &home)
	if home.Data.StudyPlan == nil || home.Data.StudyPlan.AssessedSkills != 1 {
		t.Fatalf("evidence not reflected: %s", homeResponse.Body.String())
	}
	retest := start(map[string]any{"subject": "mathematics", "sessionType": "reassessment", "knowledgeNodeKey": "ratio-word-problem", "limit": 1})
	if retest.Attempts[0].Question.ID == session.Attempts[0].Question.ID {
		t.Fatal("retest reused a graded question")
	}
	var formID string
	for _, form := range home.Data.Assessments {
		if form.FormKind == "whole_paper" {
			formID = form.ID
			break
		}
	}
	if formID == "" {
		t.Fatal("mock form missing")
	}
	mock := start(map[string]any{"subject": "mathematics", "sessionType": "whole_paper", "formId": formID})
	if len(mock.Attempts) != 12 || mock.StartedAt == nil {
		t.Fatalf("invalid mock: %#v", mock)
	}
	_, err = pool.Exec(ctx, `UPDATE learning_sessions SET started_at=now()-interval '2 hours' WHERE id=$1::uuid`, mock.ID)
	if err != nil {
		t.Fatal(err)
	}
	late := request("PATCH", "/api/v1/learning/attempts/"+mock.Attempts[0].ID, map[string]any{"response": map[string]any{"value": 1}})
	if late.Code != 409 {
		t.Fatal("expired test accepted an answer", late.Body.String())
	}
	submitted := request("POST", "/api/v1/learning/sessions/"+mock.ID+"/submit", map[string]any{})
	if submitted.Code != 200 {
		t.Fatal(submitted.Body.String())
	}
	// The same canonical question cannot inflate mastery by repetition.
	var countBefore int
	if err := pool.QueryRow(ctx, `SELECT confirmed_count FROM mastery_snapshots WHERE student_id=$1::uuid AND knowledge_node_id=(SELECT knowledge_node_id FROM question_version_nodes WHERE question_version_id=$2::uuid LIMIT 1)`, studentID, session.Attempts[0].Question.ID).Scan(&countBefore); err != nil {
		t.Fatal(err)
	}
	if countBefore != 1 {
		t.Fatal("unexpected independent evidence count", countBefore)
	}
	hinted := start(map[string]any{"subject": "mathematics", "sessionType": "practice", "knowledgeNodeKey": "ratio-word-problem", "limit": 1})
	hintedAnswer := request("PATCH", "/api/v1/learning/attempts/"+hinted.Attempts[0].ID, map[string]any{"response": map[string]any{"value": 10, "hintsUsed": 1}})
	if hintedAnswer.Code != 200 {
		t.Fatal(hintedAnswer.Body.String())
	}
	erasedHint := request("PATCH", "/api/v1/learning/attempts/"+hinted.Attempts[0].ID, map[string]any{"response": map[string]any{"value": 10, "hintsUsed": 0}})
	if erasedHint.Code != 200 {
		t.Fatal(erasedHint.Body.String())
	}
	hintedResult := request("POST", "/api/v1/learning/sessions/"+hinted.ID+"/submit", map[string]any{})
	if hintedResult.Code != 200 {
		t.Fatal(hintedResult.Body.String())
	}
	var eligible bool
	if err := pool.QueryRow(ctx, `SELECT mastery_eligible FROM grading_runs WHERE attempt_id=$1::uuid`, hinted.Attempts[0].ID).Scan(&eligible); err != nil || eligible {
		t.Fatal("hinted answer became mastery evidence", err)
	}
	wrongResponse := request("GET", "/api/v1/students/"+studentID+"/wrong-answers", nil)
	var wrong struct {
		Data []WrongAnswerDTO `json:"data"`
	}
	decodeRecorderJSON(t, wrongResponse, &wrong)
	if len(wrong.Data) == 0 {
		t.Fatal("incorrect practice answer was not recorded")
	}
	wrongID := wrong.Data[0].ID
	savedAnalysis := request("PATCH", "/api/v1/wrong-answers/"+wrongID, map[string]any{"state": "explained", "expectedUpdatedAt": wrong.Data[0].UpdatedAt.Format(time.RFC3339Nano), "errorType": "method", "explanation": "Find the value of one ratio unit first."})
	if savedAnalysis.Code != 200 {
		t.Fatal(savedAnalysis.Body.String())
	}
	var saved struct {
		Data struct {
			UpdatedAt string `json:"updatedAt"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, savedAnalysis, &saved)
	falselyResolved := request("PATCH", "/api/v1/wrong-answers/"+wrongID, map[string]any{"state": "resolved", "expectedUpdatedAt": saved.Data.UpdatedAt})
	if falselyResolved.Code != 409 {
		t.Fatal("unverified wrong answer was resolved")
	}
	goalResponse := request("POST", "/api/v1/students/"+studentID+"/goals", map[string]any{"goalType": "secondary_school", "target": map[string]any{"stage": "secondary"}})
	var goal struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, goalResponse, &goal)
	planResponse := request("POST", "/api/v1/students/"+studentID+"/plans", map[string]any{"goalId": goal.Data.ID})
	if planResponse.Code != 201 {
		t.Fatal(planResponse.Body.String())
	}
	var plan struct {
		Data struct {
			Version struct {
				Snapshot PSLEDecisionPlan `json:"snapshot"`
			} `json:"version"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, planResponse, &plan)
	if plan.Data.Version.Snapshot.LearningPlan == nil || plan.Data.Version.Snapshot.LearningPlan.AssessedSkills != 1 {
		t.Fatal("saved plan lost its learning evidence", planResponse.Body.String())
	}
	// Photographs remain family-private and cannot silently change mastery.
	var photo bytes.Buffer
	_ = png.Encode(&photo, image.NewRGBA(image.Rect(0, 0, 10, 10)))
	upload := func(authToken string) *httptest.ResponseRecorder {
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		file, _ := form.CreateFormFile("photo", "worksheet.png")
		_, _ = file.Write(photo.Bytes())
		_ = form.WriteField("subject", "mathematics")
		_ = form.WriteField("locale", "en-SG")
		_ = form.Close()
		req := httptest.NewRequest("POST", path+"/photos", &body)
		req.Header.Set("Content-Type", form.FormDataContentType())
		req.Header.Set("Authorization", "Bearer "+authToken)
		req.Header.Set("Idempotency-Key", "photo-lifecycle")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}
	uploaded := upload(token)
	if uploaded.Code != 201 {
		t.Fatal(uploaded.Body.String())
	}
	replayed := upload(token)
	if replayed.Code != 201 || calls != 1 {
		t.Fatal("photo retry was not idempotent", calls, replayed.Body.String())
	}
	history := request("GET", path+"/photos", nil)
	if history.Code != 200 {
		t.Fatal(history.Body.String())
	}
	var photos struct {
		Data []PhotoGradeResult `json:"data"`
	}
	decodeRecorderJSON(t, history, &photos)
	if len(photos.Data) != 1 || photos.Data[0].Status != "pending_review" || photos.Data[0].Stage != "p6" {
		t.Fatal(history.Body.String())
	}
	other := signInIntegrationUser(t, handler, fmt.Sprintf("photo-outsider-%d@example.test", time.Now().UnixNano()))
	if upload(other).Code != 404 {
		t.Fatal("cross-family photo access allowed")
	}
	homeResponse = request("GET", path, nil)
	decodeRecorderJSON(t, homeResponse, &home)
	if home.Data.StudyPlan.AssessedSkills != 1 {
		t.Fatal("photo changed confirmed mastery")
	}
}
