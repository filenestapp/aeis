package family

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/mail"
	"sort"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/mailer"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
)

var (
	errFamilyAccessDenied = errors.New("family access denied")
	errFamilyNotFound     = errors.New("family not found")
)

type FamilyInvitationDTO struct {
	ID             string     `json:"id"`
	Email          string     `json:"email"`
	Role           string     `json:"role"`
	StudentIDs     []string   `json:"studentIds"`
	Status         string     `json:"status"`
	ExpiresAt      time.Time  `json:"expiresAt"`
	AcceptedAt     *time.Time `json:"acceptedAt,omitempty"`
	RevokedAt      *time.Time `json:"revokedAt,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
	InviteToken    string     `json:"inviteToken,omitempty"`
	AcceptPath     string     `json:"acceptPath,omitempty"`
	DeliveryStatus string     `json:"deliveryStatus,omitempty"`
}

type FamilyMemberDTO struct {
	ID         string     `json:"id"`
	UserID     string     `json:"userId"`
	Email      string     `json:"email"`
	Role       string     `json:"role"`
	Status     string     `json:"status"`
	StudentIDs []string   `json:"studentIds"`
	AcceptedAt *time.Time `json:"acceptedAt,omitempty"`
	CreatedAt  time.Time  `json:"createdAt"`
	UpdatedAt  time.Time  `json:"updatedAt"`
}

type familyInvitationRequest struct {
	Email         string   `json:"email"`
	Role          string   `json:"role"`
	StudentIDs    []string `json:"studentIds"`
	ExpiresInDays int      `json:"expiresInDays,omitempty"`
}

type familySwitchRequest struct {
	FamilyID string `json:"familyId"`
}

func (s *Service) registerCollaborationRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/families", s.handleListFamilies)
	r.With(authService.RequireSession).Put("/families/current", s.handleSwitchFamily)
	r.With(authService.RequireSession).Get("/families/{familyId}/members", s.handleListMembers)
	r.With(authService.RequireSession).Get("/families/{familyId}/invitations", s.handleListInvitations)
	r.With(authService.RequireSession).Post("/families/{familyId}/invitations", s.handleCreateInvitation)
	r.With(authService.RequireSession).Delete("/families/{familyId}/invitations/{invitationId}", s.handleRevokeInvitation)
	r.With(authService.RequireSession).Delete("/families/{familyId}/members/{membershipId}", s.handleRevokeMember)
	r.With(authService.RequireSession).Post("/invitations/{token}/accept", s.handleAcceptInvitation)
}

func normalizeInviteEmail(value string) (string, error) {
	trimmed := strings.TrimSpace(value)
	address, err := mail.ParseAddress(trimmed)
	if err != nil || address.Address != trimmed || len(trimmed) > 254 {
		return "", errors.New("invalid email")
	}
	return strings.ToLower(trimmed), nil
}

func normalizeScopeStudentIDs(values []string, role string) ([]string, error) {
	seen := make(map[string]struct{}, len(values))
	ids := make([]string, 0, len(values))
	for _, value := range values {
		id := strings.ToLower(strings.TrimSpace(value))
		if len(id) != 36 || strings.Count(id, "-") != 4 {
			return nil, errors.New("studentIds contains an invalid id")
		}
		if _, exists := seen[id]; exists {
			continue
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
	}
	if len(ids) == 0 || role == "student" && len(ids) != 1 {
		return nil, errors.New("a scoped student id is required")
	}
	sort.Strings(ids)
	return ids, nil
}

func invitationToken() (string, string, error) {
	bytes := make([]byte, 32)
	if _, err := rand.Read(bytes); err != nil {
		return "", "", err
	}
	raw := base64.RawURLEncoding.EncodeToString(bytes)
	digest := sha256.Sum256([]byte(raw))
	return raw, hex.EncodeToString(digest[:]), nil
}

func invitationScope(ids []string) ([]byte, error) {
	return json.Marshal(map[string]any{"studentIds": ids})
}

func decodeStudentScope(scopeJSON []byte) []string {
	var scope struct {
		StudentIDs []string `json:"studentIds"`
	}
	if len(scopeJSON) == 0 || json.Unmarshal(scopeJSON, &scope) != nil {
		return []string{}
	}
	return scope.StudentIDs
}

// ScopedStudentIDs returns the student IDs granted by a membership scope.
// An empty result means that a non-owner member has no student access.
func ScopedStudentIDs(scopeJSON []byte) []string {
	return decodeStudentScope(scopeJSON)
}

// ScopeAllowsStudent applies the family membership access rule consistently
// across student, planning, learning and grading resources.
func ScopeAllowsStudent(role string, scopeJSON []byte, studentID string) bool {
	return scopeAllowsStudent(role, scopeJSON, studentID)
}

func scopeAllowsStudent(role string, scopeJSON []byte, studentID string) bool {
	if role == "family_owner" {
		return true
	}
	return containsString(decodeStudentScope(scopeJSON), studentID)
}

func containsString(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func (s *Service) familyForUser(ctx context.Context, userID, familyID string) (FamilyDTO, error) {
	var result FamilyDTO
	err := s.db.QueryRow(ctx, `
		SELECT f.id::text, f.display_name, f.display_name = $3, f.locale, f.timezone, fm.role,
		       (SELECT count(*)::int FROM family_memberships members
		        WHERE members.family_id = f.id AND members.status = 'active')
		FROM family_memberships fm
		JOIN families f ON f.id = fm.family_id
		WHERE fm.user_id = $1::uuid AND fm.family_id = $2::uuid
		  AND fm.status = 'active' AND f.status = 'active'`, userID, familyID, defaultFamilyName).Scan(
		&result.ID, &result.DisplayName, &result.IsDefaultName, &result.Locale, &result.Timezone, &result.Role, &result.MemberCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return FamilyDTO{}, errFamilyNotFound
	}
	return result, err
}

func (s *Service) familyOwner(ctx context.Context, userID, familyID string) (FamilyDTO, error) {
	result, err := s.familyForUser(ctx, userID, familyID)
	if err != nil {
		return FamilyDTO{}, err
	}
	if result.Role != "family_owner" {
		return FamilyDTO{}, errFamilyAccessDenied
	}
	return result, nil
}

func familyCollaborationError(w http.ResponseWriter, r *http.Request, status int, code, message string) {
	httpx.WriteError(w, r, status, code, message)
}

func (s *Service) handleListFamilies(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	rows, err := s.db.Query(r.Context(), `
		SELECT f.id::text, f.display_name, f.display_name = $2, f.locale, f.timezone, fm.role,
		       (SELECT count(*)::int FROM family_memberships members WHERE members.family_id = f.id AND members.status = 'active')
		FROM family_memberships fm JOIN families f ON f.id = fm.family_id
		WHERE fm.user_id = $1::uuid AND fm.status = 'active' AND f.status = 'active'
		ORDER BY (f.id = (SELECT current_family_id FROM users WHERE id = $1::uuid)) DESC, (fm.role = 'family_owner') DESC, fm.created_at`, principal.User.ID, defaultFamilyName)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer rows.Close()
	families := make([]FamilyDTO, 0)
	for rows.Next() {
		var item FamilyDTO
		if err := rows.Scan(&item.ID, &item.DisplayName, &item.IsDefaultName, &item.Locale, &item.Timezone, &item.Role, &item.MemberCount); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
			return
		}
		families = append(families, item)
	}
	if err := rows.Err(); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": families})
}

func (s *Service) handleSwitchFamily(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input familySwitchRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&input); err != nil || strings.TrimSpace(input.FamilyID) == "" {
		familyCollaborationError(w, r, http.StatusBadRequest, "FAMILY_SELECTION_INVALID", "Select a valid family")
		return
	}
	selected, err := s.familyForUser(r.Context(), principal.User.ID, strings.TrimSpace(input.FamilyID))
	if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if _, err = s.db.Exec(r.Context(), `UPDATE users SET current_family_id = $2::uuid, updated_at = now() WHERE id = $1::uuid`, principal.User.ID, selected.ID); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": selected})
}

func (s *Service) handleListMembers(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := chi.URLParam(r, "familyId")
	if _, err := s.familyForUser(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	rows, err := s.db.Query(r.Context(), `
		SELECT fm.id::text, u.id::text, u.email, fm.role, fm.status, fm.scope_json, fm.accepted_at, fm.created_at, fm.updated_at
		FROM family_memberships fm JOIN users u ON u.id = fm.user_id
		WHERE fm.family_id = $1::uuid ORDER BY (fm.role = 'family_owner') DESC, fm.created_at`, familyID)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer rows.Close()
	members := make([]FamilyMemberDTO, 0)
	for rows.Next() {
		var item FamilyMemberDTO
		var scopeJSON []byte
		if err := rows.Scan(&item.ID, &item.UserID, &item.Email, &item.Role, &item.Status, &scopeJSON, &item.AcceptedAt, &item.CreatedAt, &item.UpdatedAt); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
			return
		}
		item.StudentIDs = decodeStudentScope(scopeJSON)
		members = append(members, item)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": members})
}

func (s *Service) handleListInvitations(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	if _, err := s.familyOwner(r.Context(), principal.User.ID, chi.URLParam(r, "familyId")); errors.Is(err, errFamilyAccessDenied) {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can manage invitations")
		return
	} else if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	rows, err := s.db.Query(r.Context(), `
		SELECT id::text, email_normalized, role, scope_json, expires_at, accepted_at, revoked_at, created_at,
		       CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN accepted_at IS NOT NULL THEN 'accepted' WHEN expires_at <= now() THEN 'expired' ELSE 'pending' END
		FROM family_invitations WHERE family_id = $1::uuid ORDER BY created_at DESC`, chi.URLParam(r, "familyId"))
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer rows.Close()
	invitations := make([]FamilyInvitationDTO, 0)
	for rows.Next() {
		var item FamilyInvitationDTO
		var scopeJSON []byte
		if err := rows.Scan(&item.ID, &item.Email, &item.Role, &scopeJSON, &item.ExpiresAt, &item.AcceptedAt, &item.RevokedAt, &item.CreatedAt, &item.Status); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
			return
		}
		item.StudentIDs = decodeStudentScope(scopeJSON)
		invitations = append(invitations, item)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": invitations})
}

func (s *Service) handleCreateInvitation(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := chi.URLParam(r, "familyId")
	if _, err := s.familyOwner(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyAccessDenied) {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can manage invitations")
		return
	} else if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	var input familyInvitationRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10))
	if err := decoder.Decode(&input); err != nil {
		familyCollaborationError(w, r, http.StatusBadRequest, "FAMILY_INVITATION_REQUEST_INVALID", "Invitation request is invalid")
		return
	}
	if input.Role != "guardian" && input.Role != "student" {
		familyCollaborationError(w, r, http.StatusBadRequest, "FAMILY_INVITATION_REQUEST_INVALID", "Invitation role is invalid")
		return
	}
	email, err := normalizeInviteEmail(input.Email)
	if err != nil {
		familyCollaborationError(w, r, http.StatusBadRequest, "FAMILY_INVITATION_EMAIL_INVALID", "Invitation email is invalid")
		return
	}
	studentIDs, err := normalizeScopeStudentIDs(input.StudentIDs, input.Role)
	if err != nil {
		familyCollaborationError(w, r, http.StatusBadRequest, "FAMILY_INVITATION_SCOPE_INVALID", "Invitation must name one or more students")
		return
	}
	if input.ExpiresInDays == 0 {
		input.ExpiresInDays = 7
	}
	if input.ExpiresInDays < 1 || input.ExpiresInDays > 30 {
		familyCollaborationError(w, r, http.StatusBadRequest, "FAMILY_INVITATION_EXPIRY_INVALID", "Invitation expiry must be between one and thirty days")
		return
	}
	scopeJSON, _ := invitationScope(studentIDs)
	canonical, _ := json.Marshal(map[string]any{"email": email, "role": input.Role, "studentIds": studentIDs, "expiresInDays": input.ExpiresInDays})
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, "families.invite:"+familyID, key, idempotency.RequestHash(canonical))
	if errors.Is(err, idempotency.ErrKeyInvalid) {
		familyCollaborationError(w, r, http.StatusBadRequest, "IDEMPOTENCY_KEY_INVALID", "A valid Idempotency-Key header is required")
		return
	}
	if errors.Is(err, idempotency.ErrKeyReused) {
		familyCollaborationError(w, r, http.StatusConflict, "IDEMPOTENCY_KEY_REUSED", "The Idempotency-Key was already used for a different request")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if replay != nil {
		var payload any
		if json.Unmarshal(replay.Body, &payload) != nil || tx.Commit(r.Context()) != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
			return
		}
		httpx.WriteJSON(w, replay.Status, payload)
		return
	}
	var studentCount int
	if err := tx.QueryRow(r.Context(), `SELECT count(*)::int FROM students WHERE family_id = $1::uuid AND id::text = ANY($2::text[]) AND status <> 'deleted'`, familyID, studentIDs).Scan(&studentCount); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if studentCount != len(studentIDs) {
		familyCollaborationError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "One or more student profiles were not found")
		return
	}
	rawToken, tokenHash, err := invitationToken()
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	expiresAt := time.Now().UTC().Add(time.Duration(input.ExpiresInDays) * 24 * time.Hour)
	var invitation FamilyInvitationDTO
	var acceptedAt, revokedAt *time.Time
	err = tx.QueryRow(r.Context(), `
		INSERT INTO family_invitations(family_id, email_normalized, role, scope_json, token_hash, expires_at, invited_by_user_id)
		VALUES ($1::uuid, $2, $3, $4::jsonb, $5, $6, $7::uuid)
		RETURNING id::text, email_normalized, role, scope_json, expires_at, accepted_at, revoked_at, created_at`, familyID, email, input.Role, scopeJSON, tokenHash, expiresAt, principal.User.ID).Scan(
		&invitation.ID, &invitation.Email, &invitation.Role, &scopeJSON, &invitation.ExpiresAt, &acceptedAt, &revokedAt, &invitation.CreatedAt)
	if err != nil {
		if strings.Contains(err.Error(), "family_invitations_pending_unique_idx") {
			familyCollaborationError(w, r, http.StatusConflict, "FAMILY_INVITATION_EXISTS", "An active invitation already exists for this email")
			return
		}
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	invitation.StudentIDs = studentIDs
	invitation.Status = "pending"
	invitation.AcceptedAt = acceptedAt
	invitation.RevokedAt = revokedAt
	invitation.InviteToken = rawToken
	invitation.AcceptPath = "/invite/accept?token=" + rawToken
	invitation.DeliveryStatus = "development_link"
	if s.emailSender != nil {
		invitation.DeliveryStatus = "sent"
		message := mailer.Message{
			To:      invitation.Email,
			Subject: "You have been invited to a Singapore Education Navigator family",
			Text:    "Open this link to accept the family invitation: " + s.siteURL + invitation.AcceptPath,
			HTML:    "<p>You have been invited to a family workspace.</p><p><a href=\"" + s.siteURL + invitation.AcceptPath + "\">Accept family invitation</a></p>",
		}
		if err := s.emailSender.Send(r.Context(), message); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_INVITATION_DELIVERY_UNAVAILABLE", "The invitation email could not be sent")
			return
		}
		if !s.exposeInviteToken {
			invitation.InviteToken = ""
			invitation.AcceptPath = ""
		}
	} else if !s.exposeInviteToken {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_INVITATION_DELIVERY_UNAVAILABLE", "Invitation delivery is not configured")
		return
	}
	response := map[string]any{"data": invitation}
	// The one-time token is returned only to the creator's first response. The
	// idempotency replay record stores the invitation metadata without the raw
	// token so a database read cannot recover an active invitation link.
	replayInvitation := invitation
	replayInvitation.InviteToken = ""
	replayInvitation.AcceptPath = ""
	replayResponse := map[string]any{"data": replayInvitation}
	metadata, _ := json.Marshal(map[string]any{"role": input.Role, "studentCount": len(studentIDs)})
	if _, err = tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'family.member_invited', 'family_invitation', $3::uuid, $4, 'succeeded', $5::jsonb)`, principal.User.ID, familyID, invitation.ID, middleware.GetReqID(r.Context()), metadata); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, "families.invite:"+familyID, key, http.StatusCreated, replayResponse); err != nil || tx.Commit(r.Context()) != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, response)
}

func (s *Service) handleRevokeInvitation(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := chi.URLParam(r, "familyId")
	if _, err := s.familyOwner(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyAccessDenied) {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can manage invitations")
		return
	} else if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	invitationID := chi.URLParam(r, "invitationId")
	command, err := tx.Exec(r.Context(), `UPDATE family_invitations SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1::uuid AND family_id = $2::uuid AND accepted_at IS NULL`, invitationID, familyID)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if command.RowsAffected() == 0 {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_INVITATION_NOT_FOUND", "Invitation was not found or has already been accepted")
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome) VALUES ($1::uuid, $2::uuid, 'family.invitation_revoked', 'family_invitation', $3::uuid, $4, 'succeeded')`, principal.User.ID, familyID, invitationID, middleware.GetReqID(r.Context())); err != nil || tx.Commit(r.Context()) != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"revoked": true}})
}

func (s *Service) handleRevokeMember(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := chi.URLParam(r, "familyId")
	if _, err := s.familyOwner(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyAccessDenied) {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can revoke members")
		return
	} else if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	var role string
	if err := s.db.QueryRow(r.Context(), `SELECT role FROM family_memberships WHERE id = $1::uuid AND family_id = $2::uuid`, chi.URLParam(r, "membershipId"), familyID).Scan(&role); errors.Is(err, pgx.ErrNoRows) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_MEMBER_NOT_FOUND", "Family member was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if role == "family_owner" {
		familyCollaborationError(w, r, http.StatusConflict, "FAMILY_OWNER_REVOKE_FORBIDDEN", "The family owner cannot be revoked")
		return
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	membershipID := chi.URLParam(r, "membershipId")
	command, err := tx.Exec(r.Context(), `UPDATE family_memberships SET status = 'revoked', revoked_at = COALESCE(revoked_at, now()), updated_at = now() WHERE id = $1::uuid AND family_id = $2::uuid AND status = 'active'`, membershipID, familyID)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if command.RowsAffected() == 0 {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_MEMBER_NOT_FOUND", "Family member was not found")
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome) VALUES ($1::uuid, $2::uuid, 'family.member_access_revoked', 'family_membership', $3::uuid, $4, 'succeeded')`, principal.User.ID, familyID, membershipID, middleware.GetReqID(r.Context())); err != nil || tx.Commit(r.Context()) != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"revoked": true}})
}

func (s *Service) handleAcceptInvitation(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	token := strings.TrimSpace(chi.URLParam(r, "token"))
	if len(token) < 40 || len(token) > 128 {
		familyCollaborationError(w, r, http.StatusBadRequest, "FAMILY_INVITATION_TOKEN_INVALID", "Invitation token is invalid")
		return
	}
	digest := sha256.Sum256([]byte(token))
	tokenHash := hex.EncodeToString(digest[:])
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var familyID, email, role string
	var scopeJSON []byte
	var expiresAt time.Time
	var acceptedAt, revokedAt *time.Time
	err = tx.QueryRow(r.Context(), `SELECT family_id::text, email_normalized, role, scope_json, expires_at, accepted_at, revoked_at FROM family_invitations WHERE token_hash = $1 FOR UPDATE`, tokenHash).Scan(&familyID, &email, &role, &scopeJSON, &expiresAt, &acceptedAt, &revokedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_INVITATION_NOT_FOUND", "Invitation was not found")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if revokedAt != nil || acceptedAt != nil {
		familyCollaborationError(w, r, http.StatusConflict, "FAMILY_INVITATION_USED", "This invitation is no longer available")
		return
	}
	if time.Now().UTC().After(expiresAt) {
		familyCollaborationError(w, r, http.StatusGone, "FAMILY_INVITATION_EXPIRED", "This invitation has expired")
		return
	}
	if strings.ToLower(principal.User.Email) != email {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_INVITATION_EMAIL_MISMATCH", "Sign in with the invited email address")
		return
	}
	var membershipID, membershipStatus string
	err = tx.QueryRow(r.Context(), `SELECT id::text, status FROM family_memberships WHERE family_id = $1::uuid AND user_id = $2::uuid FOR UPDATE`, familyID, principal.User.ID).Scan(&membershipID, &membershipStatus)
	if err == nil && membershipStatus == "active" {
		familyCollaborationError(w, r, http.StatusConflict, "FAMILY_MEMBER_EXISTS", "You are already a member of this family")
		return
	}
	if err == nil && membershipStatus == "revoked" {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_MEMBER_REVOKED", "Access to this family was revoked")
		return
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	now := time.Now().UTC()
	if errors.Is(err, pgx.ErrNoRows) {
		if err = tx.QueryRow(r.Context(), `
			INSERT INTO family_memberships(family_id, user_id, role, status, scope_json, invited_by_user_id, accepted_at, created_at, updated_at)
			SELECT $1::uuid, $2::uuid, $3, 'active', $4::jsonb, invited_by_user_id, $5, created_at, $5
			FROM family_invitations WHERE token_hash = $6
			RETURNING id::text`, familyID, principal.User.ID, role, scopeJSON, now, tokenHash).Scan(&membershipID); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
			return
		}
	} else if _, err = tx.Exec(r.Context(), `UPDATE family_memberships SET role = $3, scope_json = $4::jsonb, status = 'active', accepted_at = $5, revoked_at = NULL, updated_at = $5 WHERE id = $1::uuid AND family_id = $2::uuid`, membershipID, familyID, role, scopeJSON, now); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE family_invitations SET accepted_at = $2 WHERE token_hash = $1`, tokenHash, now); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE users SET current_family_id = $2::uuid, updated_at = $3 WHERE id = $1::uuid`, principal.User.ID, familyID, now); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	metadata, _ := json.Marshal(map[string]any{"role": role})
	if _, err = tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'family.member_invitation_accepted', 'family_membership', $3::uuid, $4, 'succeeded', $5::jsonb)`, principal.User.ID, familyID, membershipID, middleware.GetReqID(r.Context()), metadata); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	family, err := currentWithQueryer(r.Context(), tx, principal.User.ID)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	response := map[string]any{"data": map[string]any{"family": family, "membershipId": membershipID, "role": role, "studentIds": decodeStudentScope(scopeJSON)}}
	if err = tx.Commit(r.Context()); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	// Queue a non-sensitive in-app confirmation after the membership is committed.
	// The one-time invitation token is intentionally never copied into the outbox.
	_, _, _ = s.QueueNotification(r.Context(), NotificationSpec{
		FamilyID:  familyID,
		UserID:    principal.User.ID,
		EventType: notificationEventFamilyInvitation,
		Channel:   "in_app",
		DedupeKey: "family-invitation-accepted:" + membershipID,
		Subject:   "Family invitation accepted",
		BodyText:  "You joined a family workspace.",
	})
	httpx.WriteJSON(w, http.StatusOK, response)
}
