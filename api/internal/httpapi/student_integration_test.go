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

func TestStudentOnboardingLifecycleAndFamilyIsolation(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatalf("create test database pool: %v", err)
	}
	defer pool.Close()

	familyService := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{
		DevMode:     true,
		JWTSecret:   "student-integration-test-secret-at-least-32-characters",
		JWTIssuer:   "student-integration-test",
		JWTAudience: "student-integration-web",
		HashPepper:  "student-integration-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	ownerToken := signInIntegrationUser(t, handler, fmt.Sprintf("student-owner-%d@example.test", time.Now().UnixNano()))

	withoutConsent := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
		"displayName": "Child",
		"consent":     map[string]any{"accepted": false, "policyVersion": "2026-08-16"},
	}, ownerToken, map[string]string{"Idempotency-Key": "student-without-consent"})
	if withoutConsent.Code != http.StatusBadRequest {
		t.Fatalf("student creation without consent status = %d, want %d", withoutConsent.Code, http.StatusBadRequest)
	}

	createBody := map[string]any{
		"displayName": "Child One",
		"consent":     map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
	}
	created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", createBody, ownerToken, map[string]string{"Idempotency-Key": "student-create"})
	if created.Code != http.StatusCreated {
		t.Fatalf("student creation status = %d, body = %s", created.Code, created.Body.String())
	}
	var createdPayload struct {
		Data struct {
			ID             string `json:"id"`
			ProfileVersion int    `json:"profileVersion"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, created, &createdPayload)
	if createdPayload.Data.ID == "" || createdPayload.Data.ProfileVersion != 1 {
		t.Fatalf("unexpected created student: %#v", createdPayload.Data)
	}
	studentID := createdPayload.Data.ID
	replayedCreate := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", createBody, ownerToken, map[string]string{"Idempotency-Key": "student-create"})
	if replayedCreate.Code != http.StatusCreated {
		t.Fatalf("replayed student creation status = %d, body = %s", replayedCreate.Code, replayedCreate.Body.String())
	}
	var replayedPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, replayedCreate, &replayedPayload)
	if replayedPayload.Data.ID != studentID {
		t.Fatalf("replayed creation returned student %q, want %q", replayedPayload.Data.ID, studentID)
	}

	stagePatch := map[string]any{
		"expectedVersion": 1,
		"onboardingStep":  2,
		"fields":          []map[string]any{{"key": "stage", "status": "known", "value": "p6"}},
	}
	stageResponse := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/students/"+studentID+"/profile", stagePatch, ownerToken, map[string]string{"Idempotency-Key": "student-stage"})
	if stageResponse.Code != http.StatusOK {
		t.Fatalf("stage patch status = %d, body = %s", stageResponse.Code, stageResponse.Body.String())
	}

	currentPatch := map[string]any{
		"expectedVersion": 2,
		"onboardingStep":  3,
		"fields": []map[string]any{
			{"key": "citizenship", "status": "unknown"},
			{"key": "student_gender", "status": "unknown"},
			{"key": "postal_code", "status": "unknown"},
			{"key": "estimated_psle_score", "status": "unknown"},
		},
	}
	currentResponse := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/students/"+studentID+"/profile", currentPatch, ownerToken, map[string]string{"Idempotency-Key": "student-current"})
	if currentResponse.Code != http.StatusOK {
		t.Fatalf("current situation patch status = %d, body = %s", currentResponse.Code, currentResponse.Body.String())
	}

	goalPatch := map[string]any{
		"expectedVersion": 3,
		"onboardingStep":  4,
		"fields":          []map[string]any{{"key": "planning_priority", "status": "known", "value": "balanced"}},
	}
	goalResponse := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/students/"+studentID+"/profile", goalPatch, ownerToken, map[string]string{"Idempotency-Key": "student-goal"})
	if goalResponse.Code != http.StatusOK {
		t.Fatalf("goal patch status = %d, body = %s", goalResponse.Code, goalResponse.Body.String())
	}

	completePatch := map[string]any{
		"expectedVersion":    4,
		"onboardingStep":     5,
		"completeOnboarding": true,
		"fields":             []map[string]any{},
	}
	completed := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/students/"+studentID+"/profile", completePatch, ownerToken, map[string]string{"Idempotency-Key": "student-complete"})
	if completed.Code != http.StatusOK {
		t.Fatalf("complete onboarding status = %d, body = %s", completed.Code, completed.Body.String())
	}
	var completedPayload struct {
		Data struct {
			OnboardingStatus string `json:"onboardingStatus"`
			ProfileVersion   int    `json:"profileVersion"`
			Completeness     struct {
				Percent int `json:"percent"`
			} `json:"completeness"`
			Fields map[string]struct {
				Status string `json:"status"`
				Value  any    `json:"value"`
			} `json:"fields"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, completed, &completedPayload)
	if completedPayload.Data.OnboardingStatus != "completed" || completedPayload.Data.ProfileVersion != 5 || completedPayload.Data.Completeness.Percent != 100 {
		t.Fatalf("unexpected completed profile: %#v", completedPayload.Data)
	}
	if completedPayload.Data.Fields["estimated_psle_score"].Status != "unknown" || completedPayload.Data.Fields["estimated_psle_score"].Value != nil {
		t.Fatalf("unknown score was not preserved: %#v", completedPayload.Data.Fields["estimated_psle_score"])
	}

	list := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students", nil, ownerToken)
	if list.Code != http.StatusOK {
		t.Fatalf("student list status = %d, body = %s", list.Code, list.Body.String())
	}
	var listPayload struct {
		Data struct {
			Students         []student.StudentDTO `json:"students"`
			CurrentStudentID *string              `json:"currentStudentId"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, list, &listPayload)
	if len(listPayload.Data.Students) != 1 || listPayload.Data.CurrentStudentID == nil || *listPayload.Data.CurrentStudentID != studentID {
		t.Fatalf("unexpected student list: %#v", listPayload.Data)
	}
	secondCreated := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
		"displayName": "Second Student",
		"consent":     map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
	}, ownerToken, map[string]string{"Idempotency-Key": "student-create-second"})
	if secondCreated.Code != http.StatusCreated {
		t.Fatalf("second student creation status = %d, body = %s", secondCreated.Code, secondCreated.Body.String())
	}
	var secondPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, secondCreated, &secondPayload)
	if secondPayload.Data.ID == "" || secondPayload.Data.ID == studentID {
		t.Fatalf("unexpected second student: %#v", secondPayload.Data)
	}
	secondList := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students", nil, ownerToken)
	if secondList.Code != http.StatusOK {
		t.Fatalf("multi-student list status = %d, body = %s", secondList.Code, secondList.Body.String())
	}
	decodeRecorderJSON(t, secondList, &listPayload)
	if len(listPayload.Data.Students) != 2 || listPayload.Data.CurrentStudentID == nil || *listPayload.Data.CurrentStudentID != secondPayload.Data.ID {
		t.Fatalf("new student was not selected independently: %#v", listPayload.Data)
	}
	selectedFirst := performJSONRequestWithHeaders(t, handler, http.MethodPut, "/api/v1/students/current", map[string]any{"studentId": studentID}, ownerToken, map[string]string{"Idempotency-Key": "student-select-first"})
	if selectedFirst.Code != http.StatusOK {
		t.Fatalf("select first student status = %d, body = %s", selectedFirst.Code, selectedFirst.Body.String())
	}
	selectedList := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students", nil, ownerToken)
	decodeRecorderJSON(t, selectedList, &listPayload)
	if listPayload.Data.CurrentStudentID == nil || *listPayload.Data.CurrentStudentID != studentID {
		t.Fatalf("student selection did not persist: %#v", listPayload.Data)
	}

	versionConflict := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/students/"+studentID+"/profile", goalPatch, ownerToken, map[string]string{"Idempotency-Key": "student-stale-version"})
	if versionConflict.Code != http.StatusConflict {
		t.Fatalf("stale profile update status = %d, want %d", versionConflict.Code, http.StatusConflict)
	}

	otherFamilyToken := signInIntegrationUser(t, handler, fmt.Sprintf("student-other-family-%d@example.test", time.Now().UnixNano()))
	otherFamilyRead := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID, nil, otherFamilyToken)
	if otherFamilyRead.Code != http.StatusNotFound {
		t.Fatalf("cross-family student read status = %d, want %d", otherFamilyRead.Code, http.StatusNotFound)
	}
	crossFamilyPatch := performJSONRequestWithHeaders(t, handler, http.MethodPatch, "/api/v1/students/"+studentID+"/profile", completePatch, otherFamilyToken, map[string]string{"Idempotency-Key": "student-cross-family"})
	if crossFamilyPatch.Code != http.StatusNotFound {
		t.Fatalf("cross-family student patch status = %d, want %d", crossFamilyPatch.Code, http.StatusNotFound)
	}
}

func signInIntegrationUser(t *testing.T, handler http.Handler, email string) string {
	t.Helper()
	challenge := performJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/challenges", map[string]string{"email": email}, "")
	if challenge.Code != http.StatusAccepted {
		t.Fatalf("challenge status = %d, body = %s", challenge.Code, challenge.Body.String())
	}
	var challengePayload struct {
		Data struct {
			DevToken string `json:"devToken"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, challenge, &challengePayload)
	verification := performJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/challenges/verify", map[string]string{"token": challengePayload.Data.DevToken}, "")
	if verification.Code != http.StatusOK {
		t.Fatalf("verification status = %d, body = %s", verification.Code, verification.Body.String())
	}
	var verificationPayload struct {
		Data struct {
			SessionToken string `json:"sessionToken"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, verification, &verificationPayload)
	return verificationPayload.Data.SessionToken
}
