package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/student"
)

func TestPlanningGoalAndImmutablePlanLifecycle(t *testing.T) {
	pool := openTestDatabase(t)
	defer pool.Close()

	familyService := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{
		DevMode:     true,
		JWTSecret:   "planning-integration-test-secret-at-least-32-characters",
		JWTIssuer:   "planning-integration-test",
		JWTAudience: "planning-integration-web",
		HashPepper:  "planning-integration-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("planning-owner-%d@example.test", time.Now().UnixNano()))

	created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
		"displayName": "Planning Child",
		"consent":     map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
	}, token, map[string]string{"Idempotency-Key": "planning-student-create"})
	if created.Code != http.StatusCreated {
		t.Fatalf("student creation status = %d, body = %s", created.Code, created.Body.String())
	}
	var createdPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, created, &createdPayload)
	studentID := createdPayload.Data.ID
	profile := map[string]any{
		"expectedVersion": 1,
		"onboardingStep":  3,
		"fields": []map[string]any{
			{"key": "stage", "status": "known", "value": "p6"},
			{"key": "estimated_psle_score", "status": "known", "value": 12},
			{"key": "citizenship", "status": "known", "value": "singapore_citizen"},
			{"key": "student_gender", "status": "known", "value": "male"},
		},
	}
	profileResponse := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/students/"+studentID+"/profile", profile, token, map[string]string{"Idempotency-Key": "planning-profile"})
	if profileResponse.Code != http.StatusOK {
		t.Fatalf("profile status = %d, body = %s", profileResponse.Code, profileResponse.Body.String())
	}

	goalBody := map[string]any{
		"goalType": "secondary_school",
		"target":   map[string]any{"stage": "secondary", "programme": "IP"},
		"owner":    "shared",
		"priority": "primary",
		"requirements": []map[string]any{{
			"requirementKey":  "psle_score_evidence",
			"category":        "academic",
			"operator":        "known",
			"target":          map[string]any{"scoreSystem": "PSLE_AL"},
			"hardRequirement": true,
		}},
	}
	goalResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/goals", goalBody, token, map[string]string{"Idempotency-Key": "planning-goal-create"})
	if goalResponse.Code != http.StatusCreated {
		t.Fatalf("goal status = %d, body = %s", goalResponse.Code, goalResponse.Body.String())
	}
	var goalPayload struct {
		Data struct {
			ID           string `json:"id"`
			Version      int    `json:"version"`
			Requirements []struct {
				RequirementKey string `json:"requirementKey"`
			} `json:"requirements"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, goalResponse, &goalPayload)
	if goalPayload.Data.ID == "" || goalPayload.Data.Version != 1 || len(goalPayload.Data.Requirements) != 1 {
		t.Fatalf("unexpected goal: %#v", goalPayload.Data)
	}
	goalReplay := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/goals", goalBody, token, map[string]string{"Idempotency-Key": "planning-goal-create"})
	if goalReplay.Code != http.StatusCreated {
		t.Fatalf("goal replay status = %d, body = %s", goalReplay.Code, goalReplay.Body.String())
	}
	goalUpdate := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/goals/"+goalPayload.Data.ID, map[string]any{
		"expectedVersion": 1,
		"state":           "candidate",
		"reason":          "Keep a balanced secondary pathway in view",
	}, token, map[string]string{"Idempotency-Key": "planning-goal-update"})
	if goalUpdate.Code != http.StatusOK {
		t.Fatalf("goal update status = %d, body = %s", goalUpdate.Code, goalUpdate.Body.String())
	}
	var goalUpdatePayload struct {
		Data struct {
			Version int    `json:"version"`
			State   string `json:"state"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, goalUpdate, &goalUpdatePayload)
	if goalUpdatePayload.Data.Version != 2 || goalUpdatePayload.Data.State != "candidate" {
		t.Fatalf("unexpected goal update: %#v", goalUpdatePayload.Data)
	}

	planBody := map[string]any{"goalId": goalPayload.Data.ID, "scenario": "psle"}
	planResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/plans", planBody, token, map[string]string{"Idempotency-Key": "planning-plan-create"})
	if planResponse.Code != http.StatusCreated {
		t.Fatalf("plan status = %d, body = %s", planResponse.Code, planResponse.Body.String())
	}
	var planPayload struct {
		Data struct {
			Plan struct {
				ID             string `json:"id"`
				CurrentVersion int    `json:"currentVersion"`
			} `json:"plan"`
			Version struct {
				Version int `json:"version"`
			} `json:"version"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, planResponse, &planPayload)
	if planPayload.Data.Plan.ID == "" || planPayload.Data.Plan.CurrentVersion != 1 || planPayload.Data.Version.Version != 1 {
		t.Fatalf("unexpected plan: %#v", planPayload.Data)
	}
	planReplay := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/plans", planBody, token, map[string]string{"Idempotency-Key": "planning-plan-create"})
	if planReplay.Code != http.StatusCreated {
		t.Fatalf("plan replay status = %d, body = %s", planReplay.Code, planReplay.Body.String())
	}

	planRead := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/plan", nil, token)
	if planRead.Code != http.StatusOK {
		t.Fatalf("plan read status = %d, body = %s", planRead.Code, planRead.Body.String())
	}

	growthRecompute := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/growth/recompute", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-growth-recompute"})
	if growthRecompute.Code != http.StatusOK {
		t.Fatalf("growth recompute status = %d, body = %s", growthRecompute.Code, growthRecompute.Body.String())
	}
	var growthPayload struct {
		Data struct {
			ActiveBottleneck struct {
				Category string `json:"category"`
			} `json:"activeBottleneck"`
			Tasks []struct {
				ID        string         `json:"id"`
				Status    string         `json:"status"`
				Metadata  map[string]any `json:"metadata"`
				UpdatedAt time.Time      `json:"updatedAt"`
			} `json:"tasks"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, growthRecompute, &growthPayload)
	if growthPayload.Data.ActiveBottleneck.Category != "decision_uncertainty" || len(growthPayload.Data.Tasks) != 3 {
		t.Fatalf("unexpected growth payload: %#v", growthPayload.Data)
	}
	growthReplay := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/growth/recompute", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-growth-recompute"})
	if growthReplay.Code != http.StatusOK {
		t.Fatalf("growth replay status = %d, body = %s", growthReplay.Code, growthReplay.Body.String())
	}
	var profileTask struct {
		ID        string
		UpdatedAt time.Time
	}
	var firstTask struct {
		ID        string
		UpdatedAt time.Time
	}
	for _, task := range growthPayload.Data.Tasks {
		if task.Metadata["code"] == "growth.diagnostic.profile" {
			profileTask.ID = task.ID
			profileTask.UpdatedAt = task.UpdatedAt
		}
		if task.Metadata["code"] == "growth.diagnostic.math" {
			firstTask.ID = task.ID
			firstTask.UpdatedAt = task.UpdatedAt
			break
		}
	}
	if firstTask.ID == "" {
		t.Fatal("expected a mathematics diagnostic task")
	}
	if profileTask.ID == "" {
		t.Fatal("expected a profile confirmation task")
	}
	taskUpdate := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/tasks/"+profileTask.ID, map[string]any{
		"expectedUpdatedAt": profileTask.UpdatedAt.Format(time.RFC3339Nano),
		"status":            "completed",
	}, token, map[string]string{"Idempotency-Key": "planning-growth-task"})
	if taskUpdate.Code != http.StatusOK {
		t.Fatalf("growth task update status = %d, body = %s", taskUpdate.Code, taskUpdate.Body.String())
	}
	staleTaskUpdate := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/tasks/"+profileTask.ID, map[string]any{
		"expectedUpdatedAt": profileTask.UpdatedAt.Format(time.RFC3339Nano),
		"status":            "todo",
	}, token, map[string]string{"Idempotency-Key": "planning-growth-task-stale"})
	if staleTaskUpdate.Code != http.StatusConflict {
		t.Fatalf("stale growth task status = %d, body = %s", staleTaskUpdate.Code, staleTaskUpdate.Body.String())
	}

	learningSessionResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/learning/sessions", map[string]any{
		"subject": "mathematics", "sessionType": "diagnostic", "taskId": firstTask.ID, "limit": 3,
	}, token, map[string]string{"Idempotency-Key": "planning-learning-session"})
	if learningSessionResponse.Code != http.StatusCreated {
		t.Fatalf("learning session status = %d, body = %s", learningSessionResponse.Code, learningSessionResponse.Body.String())
	}
	var learningSessionPayload struct {
		Data struct {
			ID       string `json:"id"`
			Attempts []struct {
				ID string `json:"id"`
			} `json:"attempts"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, learningSessionResponse, &learningSessionPayload)
	if learningSessionPayload.Data.ID == "" || len(learningSessionPayload.Data.Attempts) != 3 {
		t.Fatalf("unexpected learning session: %#v", learningSessionPayload.Data)
	}
	// Which questions a diagnostic picks depends on the published content, so
	// answer the ones it returned rather than assuming a fixed set.
	for index, attempt := range learningSessionPayload.Data.Attempts {
		var correct any
		if err := pool.QueryRow(context.Background(), `
			SELECT qv.answer_json->'value' FROM learning_attempts la
			JOIN question_versions qv ON qv.id = la.question_version_id
			WHERE la.id = $1::uuid`, attempt.ID).Scan(&correct); err != nil {
			t.Fatalf("read the answer to question %d: %v", index+1, err)
		}
		answer := map[string]any{"value": correct}
		answerResponse := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/learning/attempts/"+attempt.ID, map[string]any{"response": answer}, token, map[string]string{"Idempotency-Key": fmt.Sprintf("planning-learning-answer-%d", index+1)})
		if answerResponse.Code != http.StatusOK {
			t.Fatalf("learning answer %d status = %d, body = %s", index+1, answerResponse.Code, answerResponse.Body.String())
		}
	}
	learningSubmit := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/learning/sessions/"+learningSessionPayload.Data.ID+"/submit", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-learning-submit"})
	if learningSubmit.Code != http.StatusOK {
		t.Fatalf("learning submit status = %d, body = %s", learningSubmit.Code, learningSubmit.Body.String())
	}
	var learningSubmitPayload struct {
		Data struct {
			Score   float64 `json:"score"`
			Max     float64 `json:"maxScore"`
			Correct int     `json:"correct"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, learningSubmit, &learningSubmitPayload)
	if learningSubmitPayload.Data.Score != 3 || learningSubmitPayload.Data.Max != 3 || learningSubmitPayload.Data.Correct != 3 {
		t.Fatalf("unexpected learning result: %#v", learningSubmitPayload.Data)
	}
	growthReadAfterLearning := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/growth", nil, token)
	if growthReadAfterLearning.Code != http.StatusOK || strings.Contains(growthReadAfterLearning.Body.String(), `"activeBottleneck":`) {
		t.Fatalf("expected learning submit to refresh growth state: status = %d, body = %s", growthReadAfterLearning.Code, growthReadAfterLearning.Body.String())
	}
	growthAfterLearning := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/growth/recompute", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-growth-after-learning"})
	if growthAfterLearning.Code != http.StatusOK {
		t.Fatalf("growth after learning status = %d, body = %s", growthAfterLearning.Code, growthAfterLearning.Body.String())
	}
	var growthAfterLearningPayload struct {
		Data struct {
			ActiveBottleneck *struct {
				Category string `json:"category"`
			} `json:"activeBottleneck"`
			Gaps []struct {
				GapKey string `json:"gapKey"`
				Status string `json:"status"`
			} `json:"gaps"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, growthAfterLearning, &growthAfterLearningPayload)
	if growthAfterLearningPayload.Data.ActiveBottleneck != nil {
		t.Fatalf("expected a resolved diagnostic bottleneck after a full score: %#v", growthAfterLearningPayload.Data.ActiveBottleneck)
	}

	learningRead := performJSONRequest(t, handler, http.MethodGet, "/api/v1/learning/sessions/"+learningSessionPayload.Data.ID, nil, token)
	if learningRead.Code != http.StatusOK || !strings.Contains(learningRead.Body.String(), `"status":"graded"`) {
		t.Fatalf("learning read status = %d, body = %s", learningRead.Code, learningRead.Body.String())
	}
	learningHome := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/learning", nil, token)
	if learningHome.Code != http.StatusOK {
		t.Fatalf("learning home status = %d, body = %s", learningHome.Code, learningHome.Body.String())
	}
	var learningHomePayload struct {
		Data struct {
			Mastery []struct {
				NodeKey      string `json:"nodeKey"`
				State        string `json:"state"`
				AttemptCount int    `json:"attemptCount"`
			} `json:"mastery"`
			StudyPlan struct {
				AssessedSkills int `json:"assessedSkills"`
				Actions        []struct {
					NodeKey     string `json:"nodeKey"`
					SessionType string `json:"sessionType"`
				} `json:"actions"`
			} `json:"studyPlan"`
			AvailableSubjects []struct {
				Subject string `json:"subject"`
			} `json:"availableSubjects"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, learningHome, &learningHomePayload)
	// Skills without evidence stay visible, and the study plan covers them
	// before it returns to the three skills just answered correctly.
	assessed := map[string]bool{}
	for _, item := range learningHomePayload.Data.Mastery {
		switch {
		case item.AttemptCount == 1 && item.State == "developing":
			assessed[item.NodeKey] = true
		case item.AttemptCount != 0 || item.State != "unseen":
			t.Fatalf("unexpected mastery: %#v", item)
		}
	}
	studyPlan := learningHomePayload.Data.StudyPlan
	if len(assessed) != 3 || studyPlan.AssessedSkills != 3 || len(studyPlan.Actions) == 0 || len(learningHomePayload.Data.AvailableSubjects) < 3 {
		t.Fatalf("unexpected mastery home: %#v", learningHomePayload.Data)
	}
	if first := studyPlan.Actions[0]; first.SessionType != "diagnostic" || assessed[first.NodeKey] {
		t.Fatalf("the study plan should start with an unassessed skill: %#v", studyPlan.Actions)
	}
	subjects := map[string]bool{}
	for _, item := range learningHomePayload.Data.AvailableSubjects {
		subjects[item.Subject] = true
	}
	if !subjects["mathematics"] || !subjects["english"] || !subjects["science"] {
		t.Fatalf("expected all Alpha subjects: %#v", subjects)
	}
	learningAnalytics := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/learning/analytics?days=30", nil, token)
	if learningAnalytics.Code != http.StatusOK {
		t.Fatalf("learning analytics status = %d, body = %s", learningAnalytics.Code, learningAnalytics.Body.String())
	}
	var learningAnalyticsPayload struct {
		Data struct {
			WindowDays int `json:"windowDays"`
			Summary    struct {
				CompletedSessions int      `json:"completedSessions"`
				ConfirmedAttempts int      `json:"confirmedAttempts"`
				Ratio             *float64 `json:"ratio"`
			} `json:"summary"`
			Trend   []map[string]any `json:"trend"`
			Reviews []map[string]any `json:"reviews"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, learningAnalytics, &learningAnalyticsPayload)
	if learningAnalyticsPayload.Data.WindowDays != 30 || learningAnalyticsPayload.Data.Summary.CompletedSessions != 1 || learningAnalyticsPayload.Data.Summary.ConfirmedAttempts != 3 || learningAnalyticsPayload.Data.Summary.Ratio == nil || len(learningAnalyticsPayload.Data.Trend) != 1 || len(learningAnalyticsPayload.Data.Reviews) != 3 {
		t.Fatalf("unexpected learning analytics: %#v", learningAnalyticsPayload.Data)
	}
	for _, subject := range []struct {
		name    string
		answers []map[string]any
	}{
		{name: "english", answers: []map[string]any{{"value": "A"}, {"value": "B"}, {"value": "A"}}},
		{name: "science", answers: []map[string]any{{"value": "A"}, {"value": "A"}, {"value": "A"}}},
	} {
		keyPrefix := "planning-learning-" + subject.name
		subjectSessionResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/learning/sessions", map[string]any{
			"subject": subject.name, "sessionType": "diagnostic", "limit": 3,
		}, token, map[string]string{"Idempotency-Key": keyPrefix + "-session"})
		if subjectSessionResponse.Code != http.StatusCreated {
			t.Fatalf("%s session status = %d, body = %s", subject.name, subjectSessionResponse.Code, subjectSessionResponse.Body.String())
		}
		var subjectSessionPayload struct {
			Data struct {
				ID       string `json:"id"`
				Attempts []struct {
					ID string `json:"id"`
				} `json:"attempts"`
			} `json:"data"`
		}
		decodeRecorderJSON(t, subjectSessionResponse, &subjectSessionPayload)
		if len(subjectSessionPayload.Data.Attempts) != 3 {
			t.Fatalf("unexpected %s session: %#v", subject.name, subjectSessionPayload.Data)
		}
		for index, answer := range subject.answers {
			answerResponse := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/learning/attempts/"+subjectSessionPayload.Data.Attempts[index].ID, map[string]any{"response": answer}, token, map[string]string{"Idempotency-Key": fmt.Sprintf("%s-answer-%d", keyPrefix, index+1)})
			if answerResponse.Code != http.StatusOK {
				t.Fatalf("%s answer %d status = %d, body = %s", subject.name, index+1, answerResponse.Code, answerResponse.Body.String())
			}
		}
		submitResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/learning/sessions/"+subjectSessionPayload.Data.ID+"/submit", map[string]any{}, token, map[string]string{"Idempotency-Key": keyPrefix + "-submit"})
		if submitResponse.Code != http.StatusOK || !strings.Contains(submitResponse.Body.String(), `"score":3`) {
			t.Fatalf("%s submit status = %d, body = %s", subject.name, submitResponse.Code, submitResponse.Body.String())
		}
	}
	practiceSessionResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/learning/sessions", map[string]any{
		"subject": "mathematics", "sessionType": "practice", "knowledgeNodeKey": "fraction-of-quantity", "limit": 1,
	}, token, map[string]string{"Idempotency-Key": "planning-learning-practice"})
	if practiceSessionResponse.Code != http.StatusCreated {
		t.Fatalf("practice session status = %d, body = %s", practiceSessionResponse.Code, practiceSessionResponse.Body.String())
	}
	var practiceSessionPayload struct {
		Data struct {
			ID       string `json:"id"`
			Attempts []struct {
				ID string `json:"id"`
			} `json:"attempts"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, practiceSessionResponse, &practiceSessionPayload)
	if len(practiceSessionPayload.Data.Attempts) != 1 {
		t.Fatalf("unexpected practice session: %#v", practiceSessionPayload.Data)
	}
	practiceAnswer := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/learning/attempts/"+practiceSessionPayload.Data.Attempts[0].ID, map[string]any{"response": map[string]any{"value": 0}}, token, map[string]string{"Idempotency-Key": "planning-learning-practice-answer"})
	if practiceAnswer.Code != http.StatusOK {
		t.Fatalf("practice answer status = %d, body = %s", practiceAnswer.Code, practiceAnswer.Body.String())
	}
	practiceSubmit := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/learning/sessions/"+practiceSessionPayload.Data.ID+"/submit", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-learning-practice-submit"})
	if practiceSubmit.Code != http.StatusOK {
		t.Fatalf("practice submit status = %d, body = %s", practiceSubmit.Code, practiceSubmit.Body.String())
	}
	practiceAnalytics := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/learning/analytics?days=30", nil, token)
	if practiceAnalytics.Code != http.StatusOK {
		t.Fatalf("practice analytics status = %d, body = %s", practiceAnalytics.Code, practiceAnalytics.Body.String())
	}
	var practiceAnalyticsPayload struct {
		Data struct {
			Summary struct {
				StartedReviews   int `json:"startedReviews"`
				CompletedReviews int `json:"completedReviews"`
			} `json:"summary"`
			History []struct {
				NodeKey string `json:"nodeKey"`
			} `json:"history"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, practiceAnalytics, &practiceAnalyticsPayload)
	if practiceAnalyticsPayload.Data.Summary.StartedReviews != 1 || practiceAnalyticsPayload.Data.Summary.CompletedReviews != 1 || len(practiceAnalyticsPayload.Data.History) != 1 || practiceAnalyticsPayload.Data.History[0].NodeKey != "fraction-of-quantity" {
		t.Fatalf("unexpected review history: %#v", practiceAnalyticsPayload.Data)
	}
	practiceHome := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/learning", nil, token)
	var practiceHomePayload struct {
		Data struct {
			Mastery []struct {
				NodeKey      string `json:"nodeKey"`
				State        string `json:"state"`
				AttemptCount int    `json:"attemptCount"`
			} `json:"mastery"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, practiceHome, &practiceHomePayload)
	var fractionMastery struct {
		State        string
		AttemptCount int
	}
	for _, mastery := range practiceHomePayload.Data.Mastery {
		if mastery.NodeKey == "fraction-of-quantity" {
			fractionMastery.State = mastery.State
			fractionMastery.AttemptCount = mastery.AttemptCount
		}
	}
	if fractionMastery.AttemptCount != 2 || fractionMastery.State != "developing" {
		t.Fatalf("unexpected practice mastery: %#v", fractionMastery)
	}

	rubricSessionResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/learning/sessions", map[string]any{
		"subject": "mathematics", "sessionType": "stage_check", "knowledgeNodeKey": "multi-step-reasoning", "limit": 1,
	}, token, map[string]string{"Idempotency-Key": "planning-learning-rubric-session"})
	if rubricSessionResponse.Code != http.StatusCreated {
		t.Fatalf("rubric session status = %d, body = %s", rubricSessionResponse.Code, rubricSessionResponse.Body.String())
	}
	var rubricSessionPayload struct {
		Data struct {
			ID       string `json:"id"`
			Attempts []struct {
				ID string `json:"id"`
			} `json:"attempts"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, rubricSessionResponse, &rubricSessionPayload)
	if len(rubricSessionPayload.Data.Attempts) != 1 {
		t.Fatalf("unexpected rubric session: %#v", rubricSessionPayload.Data)
	}
	rubricAnswer := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/learning/attempts/"+rubricSessionPayload.Data.Attempts[0].ID, map[string]any{"response": map[string]any{"value": "I estimate first and multiply back to check."}}, token, map[string]string{"Idempotency-Key": "planning-learning-rubric-answer"})
	if rubricAnswer.Code != http.StatusOK {
		t.Fatalf("rubric answer status = %d, body = %s", rubricAnswer.Code, rubricAnswer.Body.String())
	}
	rubricSubmit := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/learning/sessions/"+rubricSessionPayload.Data.ID+"/submit", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-learning-rubric-submit"})
	if rubricSubmit.Code != http.StatusOK || !strings.Contains(rubricSubmit.Body.String(), `"reviewRequired":true`) {
		t.Fatalf("rubric submit status = %d, body = %s", rubricSubmit.Code, rubricSubmit.Body.String())
	}
	var providerStatus string
	if err := pool.QueryRow(context.Background(), `
		SELECT provider_status FROM grading_provider_events
		WHERE student_id = $1::uuid ORDER BY created_at DESC LIMIT 1`, studentID).Scan(&providerStatus); err != nil {
		t.Fatalf("provider audit event missing: %v", err)
	}
	if providerStatus != "disabled" && providerStatus != "used" && providerStatus != "fallback" {
		t.Fatalf("unexpected provider audit status: %s", providerStatus)
	}
	reviews := performJSONRequest(t, handler, http.MethodGet, "/api/v1/grading/reviews", nil, token)
	if reviews.Code != http.StatusOK {
		t.Fatalf("grading review list status = %d, body = %s", reviews.Code, reviews.Body.String())
	}
	var reviewsPayload struct {
		Data struct {
			Reviews []struct {
				ID             string         `json:"id"`
				Status         string         `json:"status"`
				ProposedScore  *float64       `json:"proposedScore"`
				ProposedResult map[string]any `json:"proposedResult"`
			} `json:"reviews"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, reviews, &reviewsPayload)
	if len(reviewsPayload.Data.Reviews) != 1 || reviewsPayload.Data.Reviews[0].Status != "queued" || reviewsPayload.Data.Reviews[0].ProposedScore == nil || len(reviewsPayload.Data.Reviews[0].ProposedResult) == 0 {
		t.Fatalf("unexpected grading review queue: %#v", reviewsPayload.Data)
	}
	reviewID := reviewsPayload.Data.Reviews[0].ID
	claimReview := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/grading/reviews/"+reviewID+"/claim", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-grading-claim"})
	if claimReview.Code != http.StatusOK || !strings.Contains(claimReview.Body.String(), `"status":"in_review"`) {
		t.Fatalf("grading review claim status = %d, body = %s", claimReview.Code, claimReview.Body.String())
	}
	resolveReview := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/grading/reviews/"+reviewID+"/resolve", map[string]any{"status": "approved", "score": 2, "note": "Both checks are explained."}, token, map[string]string{"Idempotency-Key": "planning-grading-resolve"})
	if resolveReview.Code != http.StatusOK || !strings.Contains(resolveReview.Body.String(), `"status":"approved"`) {
		t.Fatalf("grading review resolve status = %d, body = %s", resolveReview.Code, resolveReview.Body.String())
	}
	appealResponse := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/grading/reviews/"+reviewID+"/appeal", map[string]any{
		"reason": "I think the second criterion was not fully demonstrated.", "requestedScore": 1,
	}, token, map[string]string{"Idempotency-Key": "planning-grading-appeal"})
	if appealResponse.Code != http.StatusCreated || !strings.Contains(appealResponse.Body.String(), `"status":"submitted"`) {
		t.Fatalf("grading appeal submit status = %d, body = %s", appealResponse.Code, appealResponse.Body.String())
	}
	var appealPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, appealResponse, &appealPayload)
	if appealPayload.Data.ID == "" {
		t.Fatalf("unexpected grading appeal: %#v", appealPayload.Data)
	}
	claimAppeal := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/grading/appeals/"+appealPayload.Data.ID+"/claim", map[string]any{}, token, map[string]string{"Idempotency-Key": "planning-grading-appeal-claim"})
	if claimAppeal.Code != http.StatusOK || !strings.Contains(claimAppeal.Body.String(), `"status":"in_review"`) {
		t.Fatalf("grading appeal claim status = %d, body = %s", claimAppeal.Code, claimAppeal.Body.String())
	}
	resolveAppeal := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/grading/appeals/"+appealPayload.Data.ID+"/resolve", map[string]any{"status": "accepted", "score": 1, "note": "The second criterion is incomplete."}, token, map[string]string{"Idempotency-Key": "planning-grading-appeal-resolve"})
	if resolveAppeal.Code != http.StatusOK || !strings.Contains(resolveAppeal.Body.String(), `"status":"accepted"`) {
		t.Fatalf("grading appeal resolve status = %d, body = %s", resolveAppeal.Code, resolveAppeal.Body.String())
	}

	preview := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/plans/"+planPayload.Data.Plan.ID+"/versions:preview", map[string]any{"message": "More conservative"}, token, nil)
	if preview.Code != http.StatusOK {
		t.Fatalf("plan preview status = %d, body = %s", preview.Code, preview.Body.String())
	}
	var previewPayload struct {
		Data struct {
			Persisted bool `json:"persisted"`
			Preview   struct {
				Version int `json:"version"`
			} `json:"preview"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, preview, &previewPayload)
	if previewPayload.Data.Persisted || previewPayload.Data.Preview.Version != 2 {
		t.Fatalf("unexpected preview: %#v", previewPayload.Data)
	}

	confirmed := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/plans/"+planPayload.Data.Plan.ID+"/versions:confirm", map[string]any{"message": "More conservative"}, token, map[string]string{"Idempotency-Key": "planning-plan-confirm"})
	if confirmed.Code != http.StatusOK {
		t.Fatalf("plan confirmation status = %d, body = %s", confirmed.Code, confirmed.Body.String())
	}
	var confirmedPayload struct {
		Data struct {
			Version struct {
				Version int `json:"version"`
			} `json:"version"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, confirmed, &confirmedPayload)
	if confirmedPayload.Data.Version.Version != 2 {
		t.Fatalf("confirmed version = %d, want 2", confirmedPayload.Data.Version.Version)
	}

	versions := performJSONRequest(t, handler, http.MethodGet, "/api/v1/plans/"+planPayload.Data.Plan.ID+"/versions", nil, token)
	if versions.Code != http.StatusOK {
		t.Fatalf("versions status = %d, body = %s", versions.Code, versions.Body.String())
	}
	var versionsPayload struct {
		Data struct {
			Versions []struct {
				Version int `json:"version"`
			} `json:"versions"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, versions, &versionsPayload)
	if len(versionsPayload.Data.Versions) != 2 {
		t.Fatalf("versions = %#v, want two immutable versions", versionsPayload.Data.Versions)
	}

	var versionID string
	if err := pool.QueryRow(context.Background(), `SELECT id::text FROM plan_versions WHERE plan_id = $1::uuid ORDER BY version DESC LIMIT 1`, planPayload.Data.Plan.ID).Scan(&versionID); err != nil {
		t.Fatalf("plan version lookup failed: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE plan_versions SET generated_reason = 'tampered' WHERE id = $1::uuid`, versionID); err == nil {
		t.Fatal("expected immutable plan version update to fail")
	}
}
