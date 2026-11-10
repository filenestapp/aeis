package family

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/mailer"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

const (
	notificationMaxAttempts = 3
	notificationBatchSize   = 20
)

type NotificationSpec struct {
	FamilyID  string
	UserID    string
	StudentID string
	EventType string
	Channel   string
	DedupeKey string
	Subject   string
	BodyText  string
	BodyHTML  string
	NotBefore time.Time
}

type NotificationDeliveryDTO struct {
	ID            string     `json:"id"`
	FamilyID      string     `json:"familyId"`
	StudentID     *string    `json:"studentId,omitempty"`
	EventType     string     `json:"eventType"`
	Channel       string     `json:"channel"`
	DedupeKey     string     `json:"dedupeKey"`
	Subject       string     `json:"subject"`
	Status        string     `json:"status"`
	AttemptCount  int        `json:"attemptCount"`
	MaxAttempts   int        `json:"maxAttempts"`
	NextAttemptAt *time.Time `json:"nextAttemptAt,omitempty"`
	LastErrorCode *string    `json:"lastErrorCode,omitempty"`
	SentAt        *time.Time `json:"sentAt,omitempty"`
	CreatedAt     time.Time  `json:"createdAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
}

type notificationWork struct {
	NotificationDeliveryDTO
	To                string
	BodyText          string
	BodyHTML          *string
	Timezone          string
	PreferenceEnabled bool
	QuietHours        json.RawMessage
}

type quietHoursConfig struct {
	Start    string `json:"start"`
	End      string `json:"end"`
	Timezone string `json:"timezone"`
}

func (s *Service) registerNotificationDeliveryRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/families/{familyId}/notifications", s.handleListNotifications)
}

func (s *Service) handleListNotifications(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := strings.TrimSpace(chi.URLParam(r, "familyId"))
	if _, err := s.familyForUser(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notifications are temporarily unavailable")
		return
	}
	limit := 50
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > 100 {
			familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_LIMIT_INVALID", "Notification limit is invalid")
			return
		}
		limit = parsed
	}
	deliveries, err := s.listNotificationDeliveries(r.Context(), familyID, principal.User.ID, limit)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notifications are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": deliveries})
}

// QueueNotification creates one deduplicated delivery when the signed-in user
// has explicitly enabled the matching event/channel preference. Raw invitation
// tokens must never be passed in the subject or body.
func (s *Service) QueueNotification(ctx context.Context, spec NotificationSpec) (NotificationDeliveryDTO, bool, error) {
	if _, exists := allowedEventTypes[spec.EventType]; !exists {
		return NotificationDeliveryDTO{}, false, errors.New("notification event type is invalid")
	}
	if _, exists := allowedChannels[spec.Channel]; !exists {
		return NotificationDeliveryDTO{}, false, errors.New("notification channel is invalid")
	}
	if strings.TrimSpace(spec.FamilyID) == "" || strings.TrimSpace(spec.UserID) == "" || strings.TrimSpace(spec.DedupeKey) == "" || strings.TrimSpace(spec.Subject) == "" || strings.TrimSpace(spec.BodyText) == "" {
		return NotificationDeliveryDTO{}, false, errors.New("notification delivery fields are required")
	}
	if len(spec.DedupeKey) > 200 || len(spec.Subject) > 200 || len(spec.BodyText) > 4000 {
		return NotificationDeliveryDTO{}, false, errors.New("notification delivery fields are too long")
	}
	studentIDValue := strings.ToLower(strings.TrimSpace(spec.StudentID))
	var studentID *string
	if studentIDValue != "" {
		studentID = &studentIDValue
	}
	studentArg := nullableString(studentIDValue)
	var role string
	var scopeJSON []byte
	if err := s.db.QueryRow(ctx, `
		SELECT fm.role, fm.scope_json
		FROM family_memberships fm
		JOIN families f ON f.id = fm.family_id
		WHERE fm.family_id = $1::uuid AND fm.user_id = $2::uuid AND fm.status = 'active' AND f.status = 'active'`, spec.FamilyID, spec.UserID).Scan(&role, &scopeJSON); err != nil {
		return NotificationDeliveryDTO{}, false, err
	}
	if studentID != nil {
		if !ScopeAllowsStudent(role, scopeJSON, *studentID) {
			return NotificationDeliveryDTO{}, false, errFamilyAccessDenied
		}
		var exists bool
		if err := s.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM students WHERE id = $1::uuid AND family_id = $2::uuid AND status <> 'deleted')`, *studentID, spec.FamilyID).Scan(&exists); err != nil {
			return NotificationDeliveryDTO{}, false, err
		}
		if !exists {
			return NotificationDeliveryDTO{}, false, errFamilyNotFound
		}
	}
	var enabled bool
	err := s.db.QueryRow(ctx, `
		SELECT enabled
		FROM notification_preferences
		WHERE family_id = $1::uuid AND user_id = $2::uuid
		AND student_id IS NOT DISTINCT FROM $3::uuid
		AND event_type = $4 AND channel = $5`, spec.FamilyID, spec.UserID, studentArg, spec.EventType, spec.Channel).Scan(&enabled)
	if errors.Is(err, pgx.ErrNoRows) && studentID != nil {
		err = s.db.QueryRow(ctx, `
			SELECT enabled
			FROM notification_preferences
			WHERE family_id = $1::uuid AND user_id = $2::uuid
			AND student_id IS NULL AND event_type = $3 AND channel = $4`, spec.FamilyID, spec.UserID, spec.EventType, spec.Channel).Scan(&enabled)
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return NotificationDeliveryDTO{}, false, nil
		}
		return NotificationDeliveryDTO{}, false, err
	}
	if !enabled {
		return NotificationDeliveryDTO{}, false, nil
	}
	now := time.Now().UTC()
	nextAttempt := spec.NotBefore
	if nextAttempt.IsZero() {
		nextAttempt = now
	}
	status := "queued"
	var lastError *string
	if spec.Channel == "push" {
		status = "blocked"
		code := "CHANNEL_NOT_CONFIGURED"
		lastError = &code
		nextAttempt = time.Time{}
	} else if spec.Channel == "email" && s.emailSender == nil {
		status = "blocked"
		code := "EMAIL_PROVIDER_NOT_CONFIGURED"
		lastError = &code
		nextAttempt = time.Time{}
	}
	var delivery NotificationDeliveryDTO
	var created bool
	err = s.db.QueryRow(ctx, `
		INSERT INTO notification_deliveries(family_id, user_id, student_id, event_type, channel, dedupe_key, subject, body_text, body_html, status, max_attempts, next_attempt_at, last_error_code)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
		ON CONFLICT (user_id, channel, dedupe_key) DO NOTHING
		RETURNING id::text, family_id::text, student_id::text, event_type, channel, dedupe_key, subject, status, attempt_count, max_attempts, next_attempt_at, last_error_code, sent_at, created_at, updated_at`, spec.FamilyID, spec.UserID, studentArg, spec.EventType, spec.Channel, spec.DedupeKey, spec.Subject, spec.BodyText, nullableString(spec.BodyHTML), status, notificationMaxAttempts, nullableTime(nextAttempt), lastError).Scan(
		&delivery.ID, &delivery.FamilyID, &delivery.StudentID, &delivery.EventType, &delivery.Channel, &delivery.DedupeKey, &delivery.Subject, &delivery.Status, &delivery.AttemptCount, &delivery.MaxAttempts, &delivery.NextAttemptAt, &delivery.LastErrorCode, &delivery.SentAt, &delivery.CreatedAt, &delivery.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		delivery, err = s.deliveryByDedupe(ctx, spec.UserID, spec.Channel, spec.DedupeKey)
		return delivery, false, err
	}
	if err != nil {
		return NotificationDeliveryDTO{}, false, err
	}
	created = true
	return delivery, created, nil
}

func nullableTime(value time.Time) any {
	if value.IsZero() {
		return nil
	}
	return value
}

func (s *Service) deliveryByDedupe(ctx context.Context, userID, channel, dedupeKey string) (NotificationDeliveryDTO, error) {
	var delivery NotificationDeliveryDTO
	err := s.db.QueryRow(ctx, `SELECT id::text, family_id::text, student_id::text, event_type, channel, dedupe_key, subject, status, attempt_count, max_attempts, next_attempt_at, last_error_code, sent_at, created_at, updated_at FROM notification_deliveries WHERE user_id = $1::uuid AND channel = $2 AND dedupe_key = $3`, userID, channel, dedupeKey).Scan(
		&delivery.ID, &delivery.FamilyID, &delivery.StudentID, &delivery.EventType, &delivery.Channel, &delivery.DedupeKey, &delivery.Subject, &delivery.Status, &delivery.AttemptCount, &delivery.MaxAttempts, &delivery.NextAttemptAt, &delivery.LastErrorCode, &delivery.SentAt, &delivery.CreatedAt, &delivery.UpdatedAt)
	return delivery, err
}

func (s *Service) listNotificationDeliveries(ctx context.Context, familyID, userID string, limit int) ([]NotificationDeliveryDTO, error) {
	rows, err := s.db.Query(ctx, `SELECT id::text, family_id::text, student_id::text, event_type, channel, dedupe_key, subject, status, attempt_count, max_attempts, next_attempt_at, last_error_code, sent_at, created_at, updated_at FROM notification_deliveries WHERE family_id = $1::uuid AND user_id = $2::uuid ORDER BY created_at DESC LIMIT $3`, familyID, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	deliveries := make([]NotificationDeliveryDTO, 0)
	for rows.Next() {
		var delivery NotificationDeliveryDTO
		if err := rows.Scan(&delivery.ID, &delivery.FamilyID, &delivery.StudentID, &delivery.EventType, &delivery.Channel, &delivery.DedupeKey, &delivery.Subject, &delivery.Status, &delivery.AttemptCount, &delivery.MaxAttempts, &delivery.NextAttemptAt, &delivery.LastErrorCode, &delivery.SentAt, &delivery.CreatedAt, &delivery.UpdatedAt); err != nil {
			return nil, err
		}
		deliveries = append(deliveries, delivery)
	}
	return deliveries, rows.Err()
}

func (s *Service) ProcessDueNotifications(ctx context.Context, limit int) (int, error) {
	if limit < 1 || limit > 100 {
		limit = notificationBatchSize
	}
	if err := s.recoverStaleNotificationLocks(ctx); err != nil {
		return 0, err
	}
	rows, err := s.db.Query(ctx, `SELECT id::text FROM notification_deliveries WHERE status IN ('queued', 'retry_wait') AND (next_attempt_at IS NULL OR next_attempt_at <= now()) ORDER BY created_at LIMIT $1`, limit)
	if err != nil {
		return 0, err
	}
	ids := make([]string, 0, limit)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()
	processed := 0
	for _, id := range ids {
		work, claimed, err := s.claimNotification(ctx, id)
		if err != nil {
			return processed, err
		}
		if !claimed {
			continue
		}
		processed++
		if !work.PreferenceEnabled {
			if err := s.finishNotification(ctx, work.ID, "cancelled", "PREFERENCE_DISABLED", time.Time{}); err != nil {
				return processed, err
			}
			continue
		}
		if deferred, until := deferForQuietHours(time.Now().UTC(), work.Timezone, work.QuietHours); deferred {
			if err := s.deferNotification(ctx, work.ID, until); err != nil {
				return processed, err
			}
			continue
		}
		if work.Channel == "in_app" {
			if err := s.finishNotification(ctx, work.ID, "sent", "", time.Time{}); err != nil {
				return processed, err
			}
			continue
		}
		if work.Channel != "email" || s.emailSender == nil {
			if err := s.finishNotification(ctx, work.ID, "blocked", "CHANNEL_NOT_CONFIGURED", time.Time{}); err != nil {
				return processed, err
			}
			continue
		}
		message := mailer.Message{To: work.To, Subject: work.Subject, Text: work.BodyText}
		if work.BodyHTML != nil {
			message.HTML = *work.BodyHTML
		}
		if err := s.emailSender.Send(ctx, message); err != nil {
			if work.AttemptCount >= work.MaxAttempts {
				if finishErr := s.finishNotification(ctx, work.ID, "failed", "EMAIL_DELIVERY_FAILED", time.Time{}); finishErr != nil {
					return processed, finishErr
				}
			} else {
				if finishErr := s.finishNotification(ctx, work.ID, "retry_wait", "EMAIL_DELIVERY_FAILED", time.Now().UTC().Add(notificationBackoff(work.AttemptCount))); finishErr != nil {
					return processed, finishErr
				}
			}
			continue
		}
		if err := s.finishNotification(ctx, work.ID, "sent", "", time.Time{}); err != nil {
			return processed, err
		}
	}
	return processed, nil
}

func (s *Service) recoverStaleNotificationLocks(ctx context.Context) error {
	if _, err := s.db.Exec(ctx, `
		UPDATE notification_deliveries
		SET status = 'retry_wait', next_attempt_at = now(), locked_at = NULL, last_error_code = 'WORKER_LOCK_EXPIRED', last_error_at = now(), updated_at = now()
		WHERE status = 'sending' AND locked_at < now() - interval '10 minutes' AND attempt_count < max_attempts`); err != nil {
		return err
	}
	_, err := s.db.Exec(ctx, `
		UPDATE notification_deliveries
		SET status = 'failed', locked_at = NULL, last_error_code = 'WORKER_LOCK_EXPIRED', last_error_at = now(), updated_at = now()
		WHERE status = 'sending' AND locked_at < now() - interval '10 minutes' AND attempt_count >= max_attempts`)
	return err
}

func (s *Service) claimNotification(ctx context.Context, id string) (notificationWork, bool, error) {
	var work notificationWork
	err := s.db.QueryRow(ctx, `
		WITH candidate AS (
			SELECT d.id, u.email, d.body_text, d.body_html, f.timezone,
			       COALESCE(p.enabled, false) AS preference_enabled,
			       COALESCE(p.quiet_hours_json, '{}'::jsonb) AS quiet_hours
			FROM notification_deliveries d
			JOIN users u ON u.id = d.user_id
			JOIN families f ON f.id = d.family_id
			LEFT JOIN LATERAL (
				SELECT p.enabled, p.quiet_hours_json
				FROM notification_preferences p
				WHERE p.family_id = d.family_id AND p.user_id = d.user_id AND p.event_type = d.event_type AND p.channel = d.channel
				  AND (p.student_id IS NOT DISTINCT FROM d.student_id OR (d.student_id IS NOT NULL AND p.student_id IS NULL))
				ORDER BY (p.student_id IS NULL)
				LIMIT 1
			) p ON TRUE
			WHERE d.id = $1::uuid AND d.status IN ('queued', 'retry_wait') AND (d.next_attempt_at IS NULL OR d.next_attempt_at <= now())
			FOR UPDATE OF d SKIP LOCKED
		)
		UPDATE notification_deliveries d
		SET status = 'sending', locked_at = now(), attempt_count = attempt_count + 1, updated_at = now()
		FROM candidate c
		WHERE d.id = c.id
		RETURNING d.id::text, d.family_id::text, d.student_id::text, d.event_type, d.channel, d.dedupe_key, d.subject, d.status, d.attempt_count, d.max_attempts, d.next_attempt_at, d.last_error_code, d.sent_at, d.created_at, d.updated_at, c.email, c.body_text, c.body_html, c.timezone, c.preference_enabled, c.quiet_hours`, id).Scan(
		&work.ID, &work.FamilyID, &work.StudentID, &work.EventType, &work.Channel, &work.DedupeKey, &work.Subject, &work.Status, &work.AttemptCount, &work.MaxAttempts, &work.NextAttemptAt, &work.LastErrorCode, &work.SentAt, &work.CreatedAt, &work.UpdatedAt, &work.To, &work.BodyText, &work.BodyHTML, &work.Timezone, &work.PreferenceEnabled, &work.QuietHours)
	if errors.Is(err, pgx.ErrNoRows) {
		return notificationWork{}, false, nil
	}
	return work, err == nil, err
}

func (s *Service) deferNotification(ctx context.Context, id string, until time.Time) error {
	_, err := s.db.Exec(ctx, `UPDATE notification_deliveries SET status = 'retry_wait', attempt_count = GREATEST(attempt_count - 1, 0), next_attempt_at = $2, locked_at = NULL, updated_at = now() WHERE id = $1::uuid AND status = 'sending'`, id, until)
	return err
}

func (s *Service) finishNotification(ctx context.Context, id, status, errorCode string, nextAttempt time.Time) error {
	var sentAt any
	if status == "sent" {
		sentAt = time.Now().UTC()
	}
	var next any
	if !nextAttempt.IsZero() {
		next = nextAttempt
	}
	var lastError any
	if errorCode != "" {
		lastError = errorCode
	}
	_, err := s.db.Exec(ctx, `UPDATE notification_deliveries SET status = $2, sent_at = COALESCE($3, sent_at), next_attempt_at = $4, last_error_code = $5::text, last_error_at = CASE WHEN $5::text IS NULL THEN last_error_at ELSE now() END, locked_at = NULL, updated_at = now() WHERE id = $1::uuid AND status = 'sending'`, id, status, sentAt, next, lastError)
	return err
}

func notificationBackoff(attempt int) time.Duration {
	if attempt < 1 {
		attempt = 1
	}
	return time.Duration(1<<(attempt-1)) * time.Minute
}

func (s *Service) RunNotificationWorker(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = 30 * time.Second
	}
	_, _ = s.ProcessDueNotifications(ctx, notificationBatchSize)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, _ = s.ProcessDueNotifications(ctx, notificationBatchSize)
		}
	}
}

func deferForQuietHours(now time.Time, familyTimezone string, raw json.RawMessage) (bool, time.Time) {
	var config quietHoursConfig
	if len(raw) == 0 || json.Unmarshal(raw, &config) != nil || config.Start == "" || config.End == "" {
		return false, time.Time{}
	}
	locationName := config.Timezone
	if locationName == "" {
		locationName = familyTimezone
	}
	location, err := time.LoadLocation(locationName)
	if err != nil {
		return false, time.Time{}
	}
	start, err := time.ParseInLocation("15:04", config.Start, location)
	if err != nil {
		return false, time.Time{}
	}
	end, err := time.ParseInLocation("15:04", config.End, location)
	if err != nil || start.Equal(end) {
		return false, time.Time{}
	}
	localNow := now.In(location)
	startToday := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), start.Hour(), start.Minute(), 0, 0, location)
	endToday := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), end.Hour(), end.Minute(), 0, 0, location)
	inQuiet := false
	next := endToday
	if startToday.Before(endToday) {
		inQuiet = !localNow.Before(startToday) && localNow.Before(endToday)
	} else {
		inQuiet = !localNow.Before(startToday) || localNow.Before(endToday)
		if localNow.Before(endToday) {
			next = endToday
		} else {
			next = endToday.Add(24 * time.Hour)
		}
	}
	if !inQuiet {
		return false, time.Time{}
	}
	return true, next.UTC()
}
