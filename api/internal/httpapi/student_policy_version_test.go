package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/student"
)

// Consent must name the published policy version, and that version is stored.
func TestStudentConsentRecordsConfiguredPolicyVersion(t *testing.T) {
	pool := openTestDatabase(t)
	defer pool.Close()

	familyService := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{
		DevMode:     true,
		JWTSecret:   "policy-version-test-secret-at-least-32-characters",
		JWTIssuer:   "policy-version-test",
		JWTAudience: "policy-version-web",
		HashPepper:  "policy-version-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	if err := studentService.ConfigurePolicyVersion("2027-01-05"); err != nil {
		t.Fatalf("configure policy version: %v", err)
	}
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("policy-version-%d@example.test", time.Now().UnixNano()))

	create := func(version, key string) (int, string) {
		response := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
			"displayName": "Child",
			"consent":     map[string]any{"accepted": true, "policyVersion": version},
		}, token, map[string]string{"Idempotency-Key": key})
		var payload struct {
			Data struct {
				ID string `json:"id"`
			} `json:"data"`
		}
		if response.Code == http.StatusCreated {
			decodeRecorderJSON(t, response, &payload)
		}
		return response.Code, payload.Data.ID
	}

	if status, _ := create("2026-08-16", "policy-old"); status != http.StatusBadRequest {
		t.Fatalf("consent to an older version: status = %d, want %d", status, http.StatusBadRequest)
	}
	status, studentID := create("2027-01-05", "policy-current")
	if status != http.StatusCreated {
		t.Fatalf("consent to the current version: status = %d, want %d", status, http.StatusCreated)
	}
	var recorded string
	if err := pool.QueryRow(context.Background(), `SELECT policy_version FROM consents WHERE student_id = $1::uuid`, studentID).Scan(&recorded); err != nil {
		t.Fatalf("read consent: %v", err)
	}
	if recorded != "2027-01-05" {
		t.Fatalf("recorded policy version = %q, want 2027-01-05", recorded)
	}
}
