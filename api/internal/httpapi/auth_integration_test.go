package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestStatefulJWTLifecycle(t *testing.T) {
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
		JWTSecret:   "integration-test-jwt-secret-at-least-32-characters",
		JWTIssuer:   "integration-test",
		JWTAudience: "integration-web",
		HashPepper:  "integration-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService})
	email := fmt.Sprintf("auth-integration-%d@example.test", time.Now().UnixNano())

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
	if challengePayload.Data.DevToken == "" {
		t.Fatal("development challenge did not return a token")
	}

	verification := performJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/challenges/verify", map[string]string{"token": challengePayload.Data.DevToken}, "")
	if verification.Code != http.StatusOK {
		t.Fatalf("verification status = %d, body = %s", verification.Code, verification.Body.String())
	}
	var verificationPayload struct {
		Data struct {
			SessionToken string `json:"sessionToken"`
			FamilyID     string `json:"familyId"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, verification, &verificationPayload)
	if verificationPayload.Data.SessionToken == "" {
		t.Fatal("verification did not return a session JWT")
	}
	if verificationPayload.Data.FamilyID == "" {
		t.Fatal("verification did not initialize a family")
	}

	session := performJSONRequest(t, handler, http.MethodGet, "/api/v1/session", nil, verificationPayload.Data.SessionToken)
	if session.Code != http.StatusOK {
		t.Fatalf("session status = %d, body = %s", session.Code, session.Body.String())
	}
	me := performJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, verificationPayload.Data.SessionToken)
	if me.Code != http.StatusOK {
		t.Fatalf("current context status = %d, body = %s", me.Code, me.Body.String())
	}
	var mePayload struct {
		Data struct {
			Family struct {
				ID          string `json:"id"`
				Role        string `json:"role"`
				MemberCount int    `json:"memberCount"`
			} `json:"family"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, me, &mePayload)
	if mePayload.Data.Family.ID != verificationPayload.Data.FamilyID || mePayload.Data.Family.Role != "family_owner" || mePayload.Data.Family.MemberCount != 1 {
		t.Fatalf("unexpected current family context: %#v", mePayload.Data.Family)
	}

	missingKey := performJSONRequest(t, handler, http.MethodPost, "/api/v1/families", nil, verificationPayload.Data.SessionToken)
	if missingKey.Code != http.StatusBadRequest {
		t.Fatalf("family creation without idempotency key status = %d, want %d", missingKey.Code, http.StatusBadRequest)
	}
	ensureFamily := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families", nil, verificationPayload.Data.SessionToken, map[string]string{"Idempotency-Key": "auth-family-test"})
	if ensureFamily.Code != http.StatusOK {
		t.Fatalf("family ensure status = %d, body = %s", ensureFamily.Code, ensureFamily.Body.String())
	}
	repeatedEnsure := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families", nil, verificationPayload.Data.SessionToken, map[string]string{"Idempotency-Key": "auth-family-test"})
	if repeatedEnsure.Code != http.StatusOK {
		t.Fatalf("repeated family ensure status = %d, body = %s", repeatedEnsure.Code, repeatedEnsure.Body.String())
	}
	var repeatedPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, repeatedEnsure, &repeatedPayload)
	if repeatedPayload.Data.ID != verificationPayload.Data.FamilyID {
		t.Fatalf("idempotent family response ID = %q, want %q", repeatedPayload.Data.ID, verificationPayload.Data.FamilyID)
	}

	unauthorizedMe := performJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, "")
	if unauthorizedMe.Code != http.StatusUnauthorized {
		t.Fatalf("unauthorized current context status = %d, want %d", unauthorizedMe.Code, http.StatusUnauthorized)
	}
	logout := performJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/logout", nil, verificationPayload.Data.SessionToken)
	if logout.Code != http.StatusOK {
		t.Fatalf("logout status = %d, body = %s", logout.Code, logout.Body.String())
	}
	revoked := performJSONRequest(t, handler, http.MethodGet, "/api/v1/session", nil, verificationPayload.Data.SessionToken)
	if revoked.Code != http.StatusUnauthorized {
		t.Fatalf("revoked JWT status = %d, want %d", revoked.Code, http.StatusUnauthorized)
	}
	revokedMe := performJSONRequest(t, handler, http.MethodGet, "/api/v1/me", nil, verificationPayload.Data.SessionToken)
	if revokedMe.Code != http.StatusUnauthorized {
		t.Fatalf("revoked JWT current context status = %d, want %d", revokedMe.Code, http.StatusUnauthorized)
	}
	replay := performJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/challenges/verify", map[string]string{"token": challengePayload.Data.DevToken}, "")
	if replay.Code != http.StatusBadRequest {
		t.Fatalf("replayed challenge status = %d, want %d", replay.Code, http.StatusBadRequest)
	}
}

func performJSONRequest(t *testing.T, handler http.Handler, method, path string, body any, bearer string) *httptest.ResponseRecorder {
	return performJSONRequestWithHeaders(t, handler, method, path, body, bearer, nil)
}

func performJSONRequestWithHeaders(t *testing.T, handler http.Handler, method, path string, body any, bearer string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	var encoded bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&encoded).Encode(body); err != nil {
			t.Fatalf("encode request body: %v", err)
		}
	}
	request := httptest.NewRequest(method, path, &encoded)
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	if bearer != "" {
		request.Header.Set("Authorization", "Bearer "+bearer)
	}
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func decodeRecorderJSON(t *testing.T, response *httptest.ResponseRecorder, destination any) {
	t.Helper()
	if err := json.NewDecoder(response.Body).Decode(destination); err != nil {
		t.Fatalf("decode response body: %v", err)
	}
}
