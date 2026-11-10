package family

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const (
	notificationEventPlanDeadline      = "plan_deadline"
	notificationEventLearningReviewDue = "learning_review_due"
	notificationEventFamilyInvitation  = "family_invitation"
	notificationEventCalendarChange    = "academic_calendar_change"
	notificationEventNewsDigest        = "news_digest"
)

var (
	uuidPattern       = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$`)
	clockTimePattern  = regexp.MustCompile(`^(?:[01][0-9]|2[0-3]):[0-5][0-9]$`)
	allowedEventTypes = map[string]struct{}{
		notificationEventPlanDeadline:      {},
		notificationEventLearningReviewDue: {},
		notificationEventFamilyInvitation:  {},
		notificationEventCalendarChange:    {},
		notificationEventNewsDigest:        {},
	}
	allowedChannels = map[string]struct{}{
		"email":  {},
		"push":   {},
		"in_app": {},
	}
)

type NotificationPreferenceDTO struct {
	ID              string          `json:"id"`
	FamilyID        string          `json:"familyId"`
	StudentID       *string         `json:"studentId,omitempty"`
	EventType       string          `json:"eventType"`
	Channel         string          `json:"channel"`
	Enabled         bool            `json:"enabled"`
	LeadTimeMinutes *int            `json:"leadTimeMinutes,omitempty"`
	QuietHours      json.RawMessage `json:"quietHours"`
	CreatedAt       time.Time       `json:"createdAt"`
	UpdatedAt       time.Time       `json:"updatedAt"`
}

type notificationPreferenceRequest struct {
	StudentID       string         `json:"studentId,omitempty"`
	EventType       string         `json:"eventType"`
	Channel         string         `json:"channel"`
	Enabled         bool           `json:"enabled"`
	LeadTimeMinutes *int           `json:"leadTimeMinutes,omitempty"`
	QuietHours      map[string]any `json:"quietHours,omitempty"`
}

func (s *Service) registerNotificationRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/families/{familyId}/notification-preferences", s.handleListNotificationPreferences)
	r.With(authService.RequireSession).Put("/families/{familyId}/notification-preferences", s.handleUpsertNotificationPreference)
}

func (s *Service) handleListNotificationPreferences(w http.ResponseWriter, r *http.Request) {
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
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	var role string
	var scopeJSON []byte
	if err := s.db.QueryRow(r.Context(), `SELECT role, scope_json FROM family_memberships WHERE family_id = $1::uuid AND user_id = $2::uuid AND status = 'active'`, familyID, principal.User.ID).Scan(&role, &scopeJSON); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notification preferences are temporarily unavailable")
		return
	}
	preferences, err := s.listNotificationPreferences(r.Context(), familyID, principal.User.ID, role, scopeJSON)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notification preferences are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": preferences})
}

func (s *Service) handleUpsertNotificationPreference(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := strings.TrimSpace(chi.URLParam(r, "familyId"))
	family, err := s.familyForUser(r.Context(), principal.User.ID, familyID)
	if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	var input notificationPreferenceRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_PREFERENCE_INVALID", "Notification preference is invalid")
		return
	}
	input.EventType = strings.TrimSpace(input.EventType)
	input.Channel = strings.TrimSpace(input.Channel)
	input.StudentID = strings.ToLower(strings.TrimSpace(input.StudentID))
	if _, exists := allowedEventTypes[input.EventType]; !exists {
		familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_EVENT_INVALID", "Notification event type is invalid")
		return
	}
	if _, exists := allowedChannels[input.Channel]; !exists {
		familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_CHANNEL_INVALID", "Notification channel is invalid")
		return
	}
	if input.LeadTimeMinutes != nil && (*input.LeadTimeMinutes < 0 || *input.LeadTimeMinutes > 525600) {
		familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_LEAD_TIME_INVALID", "Notification lead time is invalid")
		return
	}
	quietHours, err := normalizeQuietHours(input.QuietHours)
	if err != nil {
		familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_QUIET_HOURS_INVALID", "Quiet hours are invalid")
		return
	}
	if input.StudentID != "" {
		if !uuidPattern.MatchString(input.StudentID) {
			familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_STUDENT_INVALID", "Student scope is invalid")
			return
		}
		var role string
		var scopeJSON []byte
		if err = s.db.QueryRow(r.Context(), `SELECT role, scope_json FROM family_memberships WHERE family_id = $1::uuid AND user_id = $2::uuid AND status = 'active'`, familyID, principal.User.ID).Scan(&role, &scopeJSON); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notification preferences are temporarily unavailable")
			return
		}
		if !ScopeAllowsStudent(role, scopeJSON, input.StudentID) {
			familyCollaborationError(w, r, http.StatusForbidden, "STUDENT_SCOPE_DENIED", "You cannot manage this student's notifications")
			return
		}
		var exists bool
		if err = s.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM students WHERE id = $1::uuid AND family_id = $2::uuid AND status <> 'deleted')`, input.StudentID, familyID).Scan(&exists); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notification preferences are temporarily unavailable")
			return
		}
		if !exists {
			familyCollaborationError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
			return
		}
	}
	preference, err := s.upsertNotificationPreference(r.Context(), family.ID, principal.User.ID, input, quietHours)
	if errors.Is(err, errNotificationPreferenceInvalid) {
		familyCollaborationError(w, r, http.StatusBadRequest, "NOTIFICATION_PREFERENCE_INVALID", "Notification preference is invalid")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notification preferences are temporarily unavailable")
		return
	}
	if _, err = s.db.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'notification.preference_updated', 'notification_preference', $3::uuid, $4, 'succeeded', $5::jsonb)`, principal.User.ID, family.ID, preference.ID, middleware.GetReqID(r.Context()), mustJSON(map[string]any{"eventType": input.EventType, "channel": input.Channel, "enabled": input.Enabled, "studentId": nullableString(input.StudentID)})); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Notification preferences are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": preference})
}

var errNotificationPreferenceInvalid = errors.New("notification preference invalid")

func normalizeQuietHours(input map[string]any) (json.RawMessage, error) {
	if input == nil {
		return json.RawMessage(`{}`), nil
	}
	if len(input) > 3 {
		return nil, errNotificationPreferenceInvalid
	}
	for key, value := range input {
		if key != "start" && key != "end" && key != "timezone" {
			return nil, errNotificationPreferenceInvalid
		}
		text, ok := value.(string)
		if !ok || strings.TrimSpace(text) == "" || len(text) > 64 {
			return nil, errNotificationPreferenceInvalid
		}
		if (key == "start" || key == "end") && !clockTimePattern.MatchString(text) {
			return nil, errNotificationPreferenceInvalid
		}
	}
	encoded, err := json.Marshal(input)
	if err != nil {
		return nil, errNotificationPreferenceInvalid
	}
	return encoded, nil
}

func nullableString(value string) any {
	if value == "" {
		return nil
	}
	return value
}

func (s *Service) listNotificationPreferences(ctx context.Context, familyID, userID, role string, scopeJSON []byte) ([]NotificationPreferenceDTO, error) {
	rows, err := s.db.Query(ctx, `SELECT id::text, family_id::text, student_id::text, event_type, channel, enabled, lead_time_minutes, quiet_hours_json, created_at, updated_at FROM notification_preferences WHERE family_id = $1::uuid AND user_id = $2::uuid ORDER BY student_id NULLS FIRST, event_type, channel`, familyID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	preferences := make([]NotificationPreferenceDTO, 0)
	for rows.Next() {
		var item NotificationPreferenceDTO
		if err := rows.Scan(&item.ID, &item.FamilyID, &item.StudentID, &item.EventType, &item.Channel, &item.Enabled, &item.LeadTimeMinutes, &item.QuietHours, &item.CreatedAt, &item.UpdatedAt); err != nil {
			return nil, err
		}
		if len(item.QuietHours) == 0 {
			item.QuietHours = json.RawMessage(`{}`)
		}
		if item.StudentID != nil && !ScopeAllowsStudent(role, scopeJSON, *item.StudentID) {
			continue
		}
		preferences = append(preferences, item)
	}
	return preferences, rows.Err()
}

func (s *Service) upsertNotificationPreference(ctx context.Context, familyID, userID string, input notificationPreferenceRequest, quietHours json.RawMessage) (NotificationPreferenceDTO, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return NotificationPreferenceDTO{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	studentID := nullableString(input.StudentID)
	if _, err = tx.Exec(ctx, `INSERT INTO notification_preferences(family_id, user_id, student_id, event_type, channel, enabled, lead_time_minutes, quiet_hours_json) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8::jsonb) ON CONFLICT DO NOTHING`, familyID, userID, studentID, input.EventType, input.Channel, input.Enabled, input.LeadTimeMinutes, quietHours); err != nil {
		return NotificationPreferenceDTO{}, err
	}
	var item NotificationPreferenceDTO
	if err = tx.QueryRow(ctx, `UPDATE notification_preferences SET enabled = $6, lead_time_minutes = $7, quiet_hours_json = $8::jsonb, updated_at = now() WHERE family_id = $1::uuid AND user_id = $2::uuid AND student_id IS NOT DISTINCT FROM $3::uuid AND event_type = $4 AND channel = $5 RETURNING id::text, family_id::text, student_id::text, event_type, channel, enabled, lead_time_minutes, quiet_hours_json, created_at, updated_at`, familyID, userID, studentID, input.EventType, input.Channel, input.Enabled, input.LeadTimeMinutes, quietHours).Scan(&item.ID, &item.FamilyID, &item.StudentID, &item.EventType, &item.Channel, &item.Enabled, &item.LeadTimeMinutes, &item.QuietHours, &item.CreatedAt, &item.UpdatedAt); err != nil {
		return NotificationPreferenceDTO{}, err
	}
	if len(item.QuietHours) == 0 {
		item.QuietHours = json.RawMessage(`{}`)
	}
	if err = tx.Commit(ctx); err != nil {
		return NotificationPreferenceDTO{}, err
	}
	return item, nil
}
