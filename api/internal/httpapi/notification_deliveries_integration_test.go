package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/mailer"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestNotificationDeliveryOutboxProcessesInAppAndDeduplicates(t *testing.T) {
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
		JWTSecret:   "notification-delivery-test-secret-at-least-32-characters",
		JWTIssuer:   "notification-delivery-test",
		JWTAudience: "notification-delivery-web",
		HashPepper:  "notification-delivery-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	email := fmt.Sprintf("notification-delivery-%d@example.test", time.Now().UnixNano())
	token := signInIntegrationUser(t, handler, email)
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
	var userID string
	if err := pool.QueryRow(context.Background(), `SELECT id::text FROM users WHERE email = $1`, email).Scan(&userID); err != nil {
		t.Fatalf("lookup test user: %v", err)
	}

	preference := performJSONRequest(t, handler, http.MethodPut, "/api/v1/families/"+familyID+"/notification-preferences", map[string]any{
		"eventType": "news_digest",
		"channel":   "in_app",
		"enabled":   true,
	}, token)
	if preference.Code != http.StatusOK {
		t.Fatalf("preference status = %d, body = %s", preference.Code, preference.Body.String())
	}

	spec := family.NotificationSpec{
		FamilyID:  familyID,
		UserID:    userID,
		EventType: "news_digest",
		Channel:   "in_app",
		DedupeKey: "news-digest:test-2026-08-17",
		Subject:   "Weekly education digest",
		BodyText:  "Your weekly education digest is ready.",
	}
	queued, created, err := familyService.QueueNotification(context.Background(), spec)
	if err != nil || !created || queued.Status != "queued" {
		t.Fatalf("queue result = %#v, created=%v, err=%v", queued, created, err)
	}
	duplicate, created, err := familyService.QueueNotification(context.Background(), spec)
	if err != nil || created || duplicate.ID != queued.ID {
		t.Fatalf("dedupe result = %#v, created=%v, err=%v", duplicate, created, err)
	}
	processed, err := familyService.ProcessDueNotifications(context.Background(), 20)
	if err != nil || processed < 1 {
		t.Fatalf("processed = %d, err=%v", processed, err)
	}

	listed := performJSONRequest(t, handler, http.MethodGet, "/api/v1/families/"+familyID+"/notifications", nil, token)
	if listed.Code != http.StatusOK {
		t.Fatalf("notifications list status = %d, body = %s", listed.Code, listed.Body.String())
	}
	var listedPayload struct {
		Data []struct {
			ID           string `json:"id"`
			Status       string `json:"status"`
			AttemptCount int    `json:"attemptCount"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, listed, &listedPayload)
	var found *struct {
		ID           string `json:"id"`
		Status       string `json:"status"`
		AttemptCount int    `json:"attemptCount"`
	}
	for index := range listedPayload.Data {
		if listedPayload.Data[index].ID == queued.ID {
			found = &listedPayload.Data[index]
			break
		}
	}
	if found == nil || found.Status != "sent" || found.AttemptCount != 1 {
		t.Fatalf("unexpected delivery list: %#v", listedPayload.Data)
	}

	pushPreference := performJSONRequest(t, handler, http.MethodPut, "/api/v1/families/"+familyID+"/notification-preferences", map[string]any{
		"eventType": "news_digest",
		"channel":   "push",
		"enabled":   true,
	}, token)
	if pushPreference.Code != http.StatusOK {
		t.Fatalf("push preference status = %d, body = %s", pushPreference.Code, pushPreference.Body.String())
	}
	blocked, created, err := familyService.QueueNotification(context.Background(), family.NotificationSpec{
		FamilyID:  familyID,
		UserID:    userID,
		EventType: "news_digest",
		Channel:   "push",
		DedupeKey: "news-digest:push:test-2026-08-17",
		Subject:   "Push digest",
		BodyText:  "Push is not configured.",
	})
	if err != nil || !created || blocked.Status != "blocked" || blocked.LastErrorCode == nil || *blocked.LastErrorCode != "CHANNEL_NOT_CONFIGURED" {
		t.Fatalf("unexpected blocked delivery: %#v, created=%v, err=%v", blocked, created, err)
	}

	mailerStub := &notificationTestSender{failures: 1}
	familyService.ConfigureMailer(mailerStub, "http://localhost:3000", true)
	emailPreference := performJSONRequest(t, handler, http.MethodPut, "/api/v1/families/"+familyID+"/notification-preferences", map[string]any{
		"eventType": "news_digest",
		"channel":   "email",
		"enabled":   true,
	}, token)
	if emailPreference.Code != http.StatusOK {
		t.Fatalf("email preference status = %d, body = %s", emailPreference.Code, emailPreference.Body.String())
	}
	emailDelivery, created, err := familyService.QueueNotification(context.Background(), family.NotificationSpec{
		FamilyID:  familyID,
		UserID:    userID,
		EventType: "news_digest",
		Channel:   "email",
		DedupeKey: "news-digest:email:test-2026-08-17",
		Subject:   "Email digest",
		BodyText:  "Email retry test.",
	})
	if err != nil || !created || emailDelivery.Status != "queued" {
		t.Fatalf("unexpected email queue: %#v, created=%v, err=%v", emailDelivery, created, err)
	}
	if _, err = familyService.ProcessDueNotifications(context.Background(), 20); err != nil {
		t.Fatalf("first email worker pass: %v", err)
	}
	var status string
	var attempts int
	if err := pool.QueryRow(context.Background(), `SELECT status, attempt_count FROM notification_deliveries WHERE id = $1::uuid`, emailDelivery.ID).Scan(&status, &attempts); err != nil {
		t.Fatalf("read retry state: %v", err)
	}
	if status != "retry_wait" || attempts != 1 {
		t.Fatalf("retry state = %s/%d", status, attempts)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE notification_deliveries SET next_attempt_at = now() WHERE id = $1::uuid`, emailDelivery.ID); err != nil {
		t.Fatalf("make retry due: %v", err)
	}
	if _, err := familyService.ProcessDueNotifications(context.Background(), 20); err != nil {
		t.Fatalf("second email worker pass: %v", err)
	}
	if err := pool.QueryRow(context.Background(), `SELECT status, attempt_count FROM notification_deliveries WHERE id = $1::uuid`, emailDelivery.ID).Scan(&status, &attempts); err != nil {
		t.Fatalf("read sent state: %v", err)
	}
	if status != "sent" || attempts != 2 || mailerStub.Count() != 2 {
		t.Fatalf("sent state = %s/%d, mail calls = %d", status, attempts, mailerStub.Count())
	}

	deletion := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/families/"+familyID+"/data-jobs", map[string]any{
		"type":         "delete_family",
		"confirmation": "DELETE FAMILY",
	}, token, map[string]string{"Idempotency-Key": "notification-delivery-delete-family"})
	if deletion.Code != http.StatusAccepted {
		t.Fatalf("cleanup family deletion status = %d, body = %s", deletion.Code, deletion.Body.String())
	}
}

type notificationTestSender struct {
	mu       sync.Mutex
	failures int
	calls    int
}

func (s *notificationTestSender) Send(context.Context, mailer.Message) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.calls++
	if s.failures > 0 {
		s.failures--
		return errors.New("test sender failure")
	}
	return nil
}

func (s *notificationTestSender) Count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.calls
}
