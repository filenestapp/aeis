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

func TestNotificationPreferencesAreScopedAndUpserted(t *testing.T) {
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
		JWTSecret:   "notification-preferences-test-secret-at-least-32-characters",
		JWTIssuer:   "notification-preferences-test",
		JWTAudience: "notification-preferences-web",
		HashPepper:  "notification-preferences-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("notification-owner-%d@example.test", time.Now().UnixNano()))

	created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
		"displayName": "Notification Child",
		"consent":     map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
	}, token, map[string]string{"Idempotency-Key": "notification-student-create"})
	if created.Code != http.StatusCreated {
		t.Fatalf("student creation status = %d, body = %s", created.Code, created.Body.String())
	}
	var studentPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, created, &studentPayload)

	familyResponse := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/current", nil, token)
	if familyResponse.Code != http.StatusOK {
		t.Fatalf("current family status = %d, body = %s", familyResponse.Code, familyResponse.Body.String())
	}
	var familyPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, familyResponse, &familyPayload)
	familyID := familyPayload.Data.ID

	initial := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/"+familyID+"/notification-preferences", nil, token)
	if initial.Code != http.StatusOK {
		t.Fatalf("initial preferences status = %d, body = %s", initial.Code, initial.Body.String())
	}

	first := performJSONRequest(t, handler, http.MethodPut, "/api/v1/families/"+familyID+"/notification-preferences", map[string]any{
		"eventType":       "plan_deadline",
		"channel":         "email",
		"enabled":         true,
		"leadTimeMinutes": 1440,
		"quietHours":      map[string]string{"start": "22:00", "end": "07:00", "timezone": "Asia/Singapore"},
	}, token)
	if first.Code != http.StatusOK {
		t.Fatalf("first preference status = %d, body = %s", first.Code, first.Body.String())
	}
	var firstPayload struct {
		Data struct {
			ID      string `json:"id"`
			Enabled bool   `json:"enabled"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, first, &firstPayload)
	if firstPayload.Data.ID == "" || !firstPayload.Data.Enabled {
		t.Fatalf("unexpected first preference: %#v", firstPayload.Data)
	}

	updated := performJSONRequest(t, handler, http.MethodPut, "/api/v1/families/"+familyID+"/notification-preferences", map[string]any{
		"eventType": "plan_deadline",
		"channel":   "email",
		"enabled":   false,
	}, token)
	if updated.Code != http.StatusOK {
		t.Fatalf("updated preference status = %d, body = %s", updated.Code, updated.Body.String())
	}
	var updatedPayload struct {
		Data struct {
			ID      string `json:"id"`
			Enabled bool   `json:"enabled"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, updated, &updatedPayload)
	if updatedPayload.Data.ID != firstPayload.Data.ID || updatedPayload.Data.Enabled {
		t.Fatalf("preference was not upserted: %#v", updatedPayload.Data)
	}

	studentScoped := performJSONRequest(t, handler, http.MethodPut, "/api/v1/families/"+familyID+"/notification-preferences", map[string]any{
		"studentId": studentPayload.Data.ID,
		"eventType": "learning_review_due",
		"channel":   "in_app",
		"enabled":   true,
	}, token)
	if studentScoped.Code != http.StatusOK {
		t.Fatalf("student scoped preference status = %d, body = %s", studentScoped.Code, studentScoped.Body.String())
	}

	invalid := performJSONRequest(t, handler, http.MethodPut, "/api/v1/families/"+familyID+"/notification-preferences", map[string]any{
		"eventType": "marketing",
		"channel":   "email",
		"enabled":   true,
	}, token)
	if invalid.Code != http.StatusBadRequest {
		t.Fatalf("invalid preference status = %d, want 400, body = %s", invalid.Code, invalid.Body.String())
	}

	listed := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/"+familyID+"/notification-preferences", nil, token)
	if listed.Code != http.StatusOK {
		t.Fatalf("listed preferences status = %d, body = %s", listed.Code, listed.Body.String())
	}
	var listedPayload struct {
		Data []struct {
			ID        string  `json:"id"`
			StudentID *string `json:"studentId"`
			Enabled   bool    `json:"enabled"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, listed, &listedPayload)
	if len(listedPayload.Data) != 2 || listedPayload.Data[0].ID == "" || listedPayload.Data[1].ID == "" {
		t.Fatalf("unexpected listed preferences: %#v", listedPayload.Data)
	}

	deletion := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families/"+familyID+"/data-jobs", map[string]any{
		"type":         "delete_family",
		"confirmation": "DELETE FAMILY",
	}, token, map[string]string{"Idempotency-Key": "notification-delete-family"})
	if deletion.Code != http.StatusAccepted {
		t.Fatalf("cleanup family deletion status = %d, body = %s", deletion.Code, deletion.Body.String())
	}
}
