package auth

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestNormalizeEmail(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		want    string
		wantErr bool
	}{
		{name: "normalizes case and whitespace", value: "  Parent@Example.COM ", want: "parent@example.com"},
		{name: "rejects display names", value: "Parent <parent@example.com>", wantErr: true},
		{name: "rejects invalid value", value: "not-an-email", wantErr: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := normalizeEmail(test.value)
			if test.wantErr {
				if err == nil {
					t.Fatal("expected an error")
				}
				return
			}
			if err != nil {
				t.Fatalf("normalizeEmail returned an error: %v", err)
			}
			if got != test.want {
				t.Fatalf("normalizeEmail = %q, want %q", got, test.want)
			}
		})
	}
}

func TestDecodeJSONRejectsTrailingContent(t *testing.T) {
	for _, body := range []string{
		`{"email":"parent@example.com"} {"extra":true}`,
		`{"email":"parent@example.com"} trailing`,
	} {
		request := httptest.NewRequest("POST", "/api/v1/auth/challenges", strings.NewReader(body))
		response := httptest.NewRecorder()
		var input challengeRequest
		if err := decodeJSON(response, request, &input); err == nil {
			t.Fatalf("expected trailing content to be rejected for %q", body)
		}
	}
}

func TestStatefulSessionJWTClaims(t *testing.T) {
	service := &Service{config: Config{
		JWTSecret:   strings.Repeat("s", 32),
		JWTIssuer:   "test-issuer",
		JWTAudience: "test-audience",
	}}
	now := time.Now().UTC().Truncate(time.Second)
	token, err := service.signSessionJWT("user-id", "session-id", "jwt-id", now, now.Add(time.Hour))
	if err != nil {
		t.Fatalf("signSessionJWT returned an error: %v", err)
	}
	claims, err := service.parseSessionJWT(token)
	if err != nil {
		t.Fatalf("parseSessionJWT returned an error: %v", err)
	}
	if claims.Subject != "user-id" || claims.SessionID != "session-id" || claims.ID != "jwt-id" {
		t.Fatalf("unexpected claims: %#v", claims)
	}

	// Change the first signature character: the last one has two unused bits, so
	// replacing it can leave the decoded signature unchanged.
	signature := strings.LastIndex(token, ".") + 1
	replacement := "A"
	if token[signature] == 'A' {
		replacement = "B"
	}
	tampered := token[:signature] + replacement + token[signature+1:]
	if _, err := service.parseSessionJWT(tampered); err == nil {
		t.Fatal("expected a tampered token to fail validation")
	}
}

func TestAuthConfigRequiresStrongSecretAndDevelopmentDelivery(t *testing.T) {
	if _, err := (Config{DevMode: true, JWTSecret: "short"}).normalized(); err == nil {
		t.Fatal("expected a short JWT secret to be rejected")
	}
	if _, err := (Config{JWTSecret: strings.Repeat("s", 32)}).normalized(); err == nil {
		t.Fatal("expected missing production delivery provider to be rejected")
	}
	config, err := (Config{DevMode: true, JWTSecret: strings.Repeat("s", 32)}).normalized()
	if err != nil {
		t.Fatalf("expected development config to be accepted: %v", err)
	}
	if config.ChallengeTTL != 15*time.Minute || config.SessionTTL != 30*24*time.Hour {
		t.Fatalf("unexpected default durations: challenge=%s session=%s", config.ChallengeTTL, config.SessionTTL)
	}
}

func TestPasswordHashRoundTrip(t *testing.T) {
	hash, err := hashPassword("correct-horse-battery")
	if err != nil {
		t.Fatalf("hashPassword returned an error: %v", err)
	}
	if !verifyPassword(hash, "correct-horse-battery") {
		t.Fatal("hashed password did not verify")
	}
	if verifyPassword(hash, "wrong-password") {
		t.Fatal("wrong password unexpectedly verified")
	}
	if err := validatePassword("short"); err == nil {
		t.Fatal("expected short password to be rejected")
	}
}

func TestRandomCodeIsSixDigits(t *testing.T) {
	code, err := randomCode()
	if err != nil {
		t.Fatalf("randomCode returned an error: %v", err)
	}
	if len(code) != 6 {
		t.Fatalf("randomCode length = %d, want 6", len(code))
	}
}
