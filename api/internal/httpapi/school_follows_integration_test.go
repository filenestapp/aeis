package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSchoolFollowQueuesP1ReminderOnce(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatalf("create test database pool: %v", err)
	}
	defer pool.Close()
	familyService := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{
		DevMode:     true,
		JWTSecret:   "school-follow-test-secret-at-least-32-characters",
		JWTIssuer:   "school-follow-test",
		JWTAudience: "school-follow-web",
		HashPepper:  "school-follow-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: student.NewService(pool, familyService)})

	var slug string
	if err := pool.QueryRow(ctx, `
		INSERT INTO institutions(slug, canonical_name, normalized_name, level)
		VALUES ($1, 'Follow Test Primary School', $1, 'primary') RETURNING slug`,
		fmt.Sprintf("follow-test-%d", time.Now().UnixNano())).Scan(&slug); err != nil {
		t.Fatalf("insert test school: %v", err)
	}
	defer pool.Exec(ctx, `DELETE FROM institutions WHERE slug = $1`, slug)

	if response := performJSONRequest(t, handler, http.MethodPut, "/api/v1/school-follows/"+slug, nil, ""); response.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous follow status = %d", response.Code)
	}
	email := fmt.Sprintf("school-follow-%d@example.test", time.Now().UnixNano())
	token := signInIntegrationUser(t, handler, email)
	if response := performJSONRequest(t, handler, http.MethodPut, "/api/v1/school-follows/no-such-school", nil, token); response.Code != http.StatusNotFound {
		t.Fatalf("unknown school follow status = %d", response.Code)
	}
	followed := performJSONRequest(t, handler, http.MethodPut, "/api/v1/school-follows/"+slug, nil, token)
	if followed.Code != http.StatusOK {
		t.Fatalf("follow status = %d, body = %s", followed.Code, followed.Body.String())
	}
	var payload struct {
		Data SchoolFollowsDTO `json:"data"`
	}
	decodeRecorderJSON(t, followed, &payload)
	if len(payload.Data.Schools) != 1 || payload.Data.Schools[0].Slug != slug || !payload.Data.RemindersEnabled {
		t.Fatalf("follow payload = %+v", payload.Data)
	}
	// Following twice is harmless.
	if again := performJSONRequest(t, handler, http.MethodPut, "/api/v1/school-follows/"+slug, nil, token); again.Code != http.StatusOK {
		t.Fatalf("second follow status = %d", again.Code)
	}

	now := time.Now()
	phase := fmt.Sprintf("T%d", now.UnixNano()%100000)
	var windowID int64
	if err := pool.QueryRow(ctx, `
		INSERT INTO p1_registration_windows(year, phase, opens_at, closes_at, source_document_id)
		VALUES (2099, $1, $2, $3, (SELECT min(id) FROM raw_documents)) RETURNING id`,
		phase, now.Add(3*24*time.Hour), now.Add(4*24*time.Hour)).Scan(&windowID); err != nil {
		t.Fatalf("insert test window: %v", err)
	}
	defer pool.Exec(ctx, `DELETE FROM p1_registration_windows WHERE id = $1`, windowID)

	if _, err := familyService.QueueAdmissionReminders(ctx, now); err != nil {
		t.Fatalf("queue reminders: %v", err)
	}
	if _, err := familyService.QueueAdmissionReminders(ctx, now.Add(time.Hour)); err != nil {
		t.Fatalf("queue reminders again: %v", err)
	}
	var count int
	var subject, body string
	if err := pool.QueryRow(ctx, `
		SELECT count(*), max(d.subject), max(d.body_text)
		FROM notification_deliveries d JOIN users u ON u.id = d.user_id
		WHERE u.email = $1 AND d.dedupe_key = $2`, email, "p1-window:2099:"+phase+":7d").Scan(&count, &subject, &body); err != nil {
		t.Fatalf("read queued reminders: %v", err)
	}
	if count != 1 || !strings.Contains(subject, phase) || !strings.Contains(body, "Follow Test Primary School") {
		t.Fatalf("queued %d reminders, subject %q, body %q", count, subject, body)
	}

	unfollowed := performJSONRequest(t, handler, http.MethodDelete, "/api/v1/school-follows/"+slug, nil, token)
	decodeRecorderJSON(t, unfollowed, &payload)
	if unfollowed.Code != http.StatusOK || len(payload.Data.Schools) != 0 {
		t.Fatalf("unfollow status = %d, payload = %+v", unfollowed.Code, payload.Data)
	}
}
