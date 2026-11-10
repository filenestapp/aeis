package family

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
)

const createFamilyScope = "families.create_default"

func (s *Service) RegisterRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/me", s.handleMe)
	r.With(authService.RequireSession).Get("/families/current", s.handleCurrent)
	r.With(authService.RequireSession).Post("/families", s.handleCreate)
	s.registerCollaborationRoutes(r, authService)
	s.registerNotificationRoutes(r, authService)
	s.registerNotificationDeliveryRoutes(r, authService)
	s.registerPrivacyRoutes(r, authService)
}

func (s *Service) handleMe(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	family, err := s.Current(r.Context(), principal.User.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Create a family to continue")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{
		"user": principal.User, "family": family,
	}})
}

func (s *Service) handleCurrent(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	family, err := s.Current(r.Context(), principal.User.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Create a family to continue")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": family})
}

func (s *Service) handleCreate(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if key == "" || len(key) > 128 {
		httpx.WriteError(w, r, http.StatusBadRequest, "IDEMPOTENCY_KEY_INVALID", "A valid Idempotency-Key header is required")
		return
	}

	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, err = tx.Exec(r.Context(), `SELECT id FROM users WHERE id = $1::uuid FOR UPDATE`, principal.User.ID); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}

	hash := sha256.Sum256(nil)
	requestHash := hex.EncodeToString(hash[:])
	var storedHash string
	var responseStatus *int
	var responseJSON []byte
	err = tx.QueryRow(r.Context(), `
		INSERT INTO idempotency_keys(actor_user_id, scope, idempotency_key, request_hash, expires_at)
		VALUES ($1::uuid, $2, $3, $4, now() + interval '24 hours')
		ON CONFLICT (actor_user_id, scope, idempotency_key) DO UPDATE SET idempotency_key = EXCLUDED.idempotency_key
		RETURNING request_hash, response_status, response_json`, principal.User.ID, createFamilyScope, key, requestHash,
	).Scan(&storedHash, &responseStatus, &responseJSON)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if storedHash != requestHash {
		httpx.WriteError(w, r, http.StatusConflict, "IDEMPOTENCY_KEY_REUSED", "The Idempotency-Key was already used for a different request")
		return
	}
	if responseStatus != nil && len(responseJSON) > 0 {
		var response any
		if json.Unmarshal(responseJSON, &response) == nil {
			if err = tx.Commit(r.Context()); err == nil {
				httpx.WriteJSON(w, *responseStatus, response)
				return
			}
		}
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}

	familyID, created, err := s.EnsureForUser(r.Context(), tx, principal.User.ID, principal.User.Locale, principal.User.Timezone, time.Now().UTC())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	family, err := currentWithQueryer(r.Context(), tx, principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	response := map[string]any{"data": family}
	encodedResponse, err := json.Marshal(response)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		UPDATE idempotency_keys
		SET response_status = $4, response_json = $5::jsonb, completed_at = now()
		WHERE actor_user_id = $1::uuid AND scope = $2 AND idempotency_key = $3`,
		principal.User.ID, createFamilyScope, key, status, encodedResponse); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome)
		VALUES ($1::uuid, $2::uuid, 'family.ensure_default', 'family', $2, $3, 'succeeded')`,
		principal.User.ID, familyID, middleware.GetReqID(r.Context())); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, status, response)
}
