package httpapi

import (
	"context"
	"encoding/json"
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

func TestFamilyPrivacyExportAndDeleteStudent(t *testing.T) {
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
		JWTSecret:   "family-privacy-test-secret-at-least-32-characters",
		JWTIssuer:   "family-privacy-test",
		JWTAudience: "family-privacy-web",
		HashPepper:  "family-privacy-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("privacy-owner-%d@example.test", time.Now().UnixNano()))
	created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
		"displayName": "Privacy Child",
		"consent":     map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
	}, token, map[string]string{"Idempotency-Key": "privacy-student-create"})
	if created.Code != http.StatusCreated {
		t.Fatalf("student creation status = %d, body = %s", created.Code, created.Body.String())
	}
	var studentPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, created, &studentPayload)
	studentID := studentPayload.Data.ID
	familyResponse := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/current", nil, token)
	var familyPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, familyResponse, &familyPayload)
	familyID := familyPayload.Data.ID

	export := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families/"+familyID+"/data-jobs", map[string]any{"type": "export"}, token, map[string]string{"Idempotency-Key": "privacy-export"})
	if export.Code != http.StatusAccepted {
		t.Fatalf("export status = %d, body = %s", export.Code, export.Body.String())
	}
	var exportPayload struct {
		Data struct {
			ID     string          `json:"id"`
			Status string          `json:"status"`
			Result json.RawMessage `json:"result"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, export, &exportPayload)
	if exportPayload.Data.ID == "" || exportPayload.Data.Status != "succeeded" {
		t.Fatalf("export did not complete: %#v", exportPayload.Data)
	}
	if !containsJSONText(exportPayload.Data.Result, studentID) {
		t.Fatalf("export result did not include student %q: %s", studentID, exportPayload.Data.Result)
	}
	globalJob := performJSONRequest(t, handler, http.MethodGet, "/api/v1/data-jobs/"+exportPayload.Data.ID, nil, token)
	if globalJob.Code != http.StatusOK {
		t.Fatalf("global job status = %d, body = %s", globalJob.Code, globalJob.Body.String())
	}

	deletion := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families/"+familyID+"/data-jobs", map[string]any{
		"type":         "delete_student",
		"studentId":    studentID,
		"confirmation": "DELETE STUDENT",
	}, token, map[string]string{"Idempotency-Key": "privacy-delete-student"})
	if deletion.Code != http.StatusAccepted {
		t.Fatalf("student deletion status = %d, body = %s", deletion.Code, deletion.Body.String())
	}
	var deletionPayload struct {
		Data struct {
			ID     string `json:"id"`
			Status string `json:"status"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, deletion, &deletionPayload)
	if deletionPayload.Data.Status != "succeeded" {
		t.Fatalf("student deletion did not complete: %#v", deletionPayload.Data)
	}
	read := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID, nil, token)
	if read.Code != http.StatusNotFound {
		t.Fatalf("deleted student read status = %d, want 404, body = %s", read.Code, read.Body.String())
	}
	clearedExport := performJSONRequest(t, handler, http.MethodGet, "/api/v1/data-jobs/"+exportPayload.Data.ID, nil, token)
	var clearedPayload struct {
		Data struct {
			Result json.RawMessage `json:"result"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, clearedExport, &clearedPayload)
	if containsJSONText(clearedPayload.Data.Result, studentID) {
		t.Fatalf("stored export still contains deleted student: %s", clearedPayload.Data.Result)
	}
	second := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
		"displayName": "Family Delete Child",
		"consent":     map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
	}, token, map[string]string{"Idempotency-Key": "privacy-second-student"})
	if second.Code != http.StatusCreated {
		t.Fatalf("second student creation status = %d, body = %s", second.Code, second.Body.String())
	}
	familyDeletion := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families/"+familyID+"/data-jobs", map[string]any{
		"type":         "delete_family",
		"confirmation": "DELETE FAMILY",
	}, token, map[string]string{"Idempotency-Key": "privacy-delete-family"})
	if familyDeletion.Code != http.StatusAccepted {
		t.Fatalf("family deletion status = %d, body = %s", familyDeletion.Code, familyDeletion.Body.String())
	}
	var familyDeletionPayload struct {
		Data struct {
			ID     string `json:"id"`
			Status string `json:"status"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, familyDeletion, &familyDeletionPayload)
	if familyDeletionPayload.Data.Status != "succeeded" {
		t.Fatalf("family deletion did not complete: %#v", familyDeletionPayload.Data)
	}
	currentAfterDelete := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/current", nil, token)
	if currentAfterDelete.Code != http.StatusNotFound {
		t.Fatalf("current family after deletion status = %d, want 404, body = %s", currentAfterDelete.Code, currentAfterDelete.Body.String())
	}
	globalDeletionJob := performJSONRequest(t, handler, http.MethodGet, "/api/v1/data-jobs/"+familyDeletionPayload.Data.ID, nil, token)
	if globalDeletionJob.Code != http.StatusOK {
		t.Fatalf("deleted family job read status = %d, body = %s", globalDeletionJob.Code, globalDeletionJob.Body.String())
	}
}

func containsJSONText(raw json.RawMessage, value string) bool {
	return len(raw) > 0 && string(raw) != "null" && containsStringForTest(string(raw), value)
}

func containsStringForTest(haystack, needle string) bool {
	for i := 0; i+len(needle) <= len(haystack); i++ {
		if haystack[i:i+len(needle)] == needle {
			return true
		}
	}
	return false
}
