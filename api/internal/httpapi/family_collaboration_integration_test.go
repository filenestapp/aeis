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

func TestFamilyInvitationScopeAcceptAndRevoke(t *testing.T) {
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
		JWTSecret:   "family-collaboration-test-secret-at-least-32-characters",
		JWTIssuer:   "family-collaboration-test",
		JWTAudience: "family-collaboration-web",
		HashPepper:  "family-collaboration-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	ownerEmail := fmt.Sprintf("family-owner-%d@example.test", time.Now().UnixNano())
	ownerToken := signInIntegrationUser(t, handler, ownerEmail)

	studentIDs := make([]string, 0, 2)
	for _, name := range []string{"Scoped Child One", "Scoped Child Two"} {
		created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
			"displayName": name,
			"consent":     map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
		}, ownerToken, map[string]string{"Idempotency-Key": "family-student-" + name})
		if created.Code != http.StatusCreated {
			t.Fatalf("student creation status = %d, body = %s", created.Code, created.Body.String())
		}
		var payload struct {
			Data struct {
				ID string `json:"id"`
			} `json:"data"`
		}
		decodeRecorderJSON(t, created, &payload)
		studentIDs = append(studentIDs, payload.Data.ID)
	}
	familyResponse := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/current", nil, ownerToken)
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

	inviteBody := map[string]any{"email": fmt.Sprintf("guardian-%d@example.test", time.Now().UnixNano()), "role": "guardian", "studentIds": []string{studentIDs[0]}, "expiresInDays": 7}
	invite := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families/"+familyID+"/invitations", inviteBody, ownerToken, map[string]string{"Idempotency-Key": "family-invite-1"})
	if invite.Code != http.StatusCreated {
		t.Fatalf("invitation status = %d, body = %s", invite.Code, invite.Body.String())
	}
	var invitePayload struct {
		Data struct {
			ID          string `json:"id"`
			InviteToken string `json:"inviteToken"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, invite, &invitePayload)
	if invitePayload.Data.ID == "" || invitePayload.Data.InviteToken == "" {
		t.Fatalf("invitation did not return a usable development accept token: %s", invite.Body.String())
	}
	replay := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families/"+familyID+"/invitations", inviteBody, ownerToken, map[string]string{"Idempotency-Key": "family-invite-1"})
	if replay.Code != http.StatusCreated {
		t.Fatalf("invitation replay status = %d, body = %s", replay.Code, replay.Body.String())
	}

	guardianToken := signInIntegrationUser(t, handler, inviteBody["email"].(string))
	accepted := performJSONRequest(t, handler, http.MethodPost, "/api/v1/invitations/"+invitePayload.Data.InviteToken+"/accept", nil, guardianToken)
	if accepted.Code != http.StatusOK {
		t.Fatalf("invitation acceptance status = %d, body = %s", accepted.Code, accepted.Body.String())
	}
	guardianStudents := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students", nil, guardianToken)
	if guardianStudents.Code != http.StatusOK {
		t.Fatalf("scoped guardian students status = %d, body = %s", guardianStudents.Code, guardianStudents.Body.String())
	}
	var guardianPayload struct {
		Data struct {
			Students []struct {
				ID string `json:"id"`
			} `json:"students"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, guardianStudents, &guardianPayload)
	if len(guardianPayload.Data.Students) != 1 || guardianPayload.Data.Students[0].ID != studentIDs[0] {
		t.Fatalf("guardian scope leaked students: %#v", guardianPayload.Data.Students)
	}
	otherStudentRead := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentIDs[1], nil, guardianToken)
	if otherStudentRead.Code != http.StatusNotFound {
		t.Fatalf("out-of-scope student read status = %d, want 404, body = %s", otherStudentRead.Code, otherStudentRead.Body.String())
	}

	members := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/"+familyID+"/members", nil, ownerToken)
	if members.Code != http.StatusOK {
		t.Fatalf("members status = %d, body = %s", members.Code, members.Body.String())
	}
	var membersPayload struct {
		Data []struct {
			ID    string `json:"id"`
			Role  string `json:"role"`
			Email string `json:"email"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, members, &membersPayload)
	var guardianMembershipID string
	for _, member := range membersPayload.Data {
		if member.Role == "guardian" {
			guardianMembershipID = member.ID
		}
	}
	if guardianMembershipID == "" {
		t.Fatalf("guardian membership was not listed: %#v", membersPayload.Data)
	}
	revoked := performJSONRequest(t, handler, http.MethodDelete, "/api/v1/families/"+familyID+"/members/"+guardianMembershipID, nil, ownerToken)
	if revoked.Code != http.StatusOK {
		t.Fatalf("member revoke status = %d, body = %s", revoked.Code, revoked.Body.String())
	}
	postRevoke := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentIDs[0], nil, guardianToken)
	if postRevoke.Code != http.StatusNotFound {
		t.Fatalf("revoked member read status = %d, want 404, body = %s", postRevoke.Code, postRevoke.Body.String())
	}
}
