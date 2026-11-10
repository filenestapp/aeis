package auth

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/mailer"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
)

type challengeRequest struct {
	Email string `json:"email"`
}

type verifyRequest struct {
	Token string `json:"token"`
}

type passwordLoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type registrationVerifyRequest struct {
	Email    string `json:"email"`
	Code     string `json:"code"`
	Password string `json:"password"`
}

type googleExchangeRequest struct {
	Code        string `json:"code"`
	RedirectURI string `json:"redirectUri"`
}

type challengeResponse struct {
	Status    string    `json:"status"`
	ExpiresAt time.Time `json:"expiresAt"`
	DevToken  string    `json:"devToken,omitempty"`
	DevCode   string    `json:"devCode,omitempty"`
}

type verifyResponse struct {
	SessionToken string    `json:"sessionToken"`
	ExpiresAt    time.Time `json:"expiresAt"`
	User         UserDTO   `json:"user"`
	FamilyID     string    `json:"familyId,omitempty"`
}

type principalContextKey struct{}

func PrincipalFromContext(ctx context.Context) (*Principal, bool) {
	principal, ok := ctx.Value(principalContextKey{}).(*Principal)
	return principal, ok
}

func (s *Service) RequireSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal, err := s.AuthenticateRequest(r)
		if err != nil {
			httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), principalContextKey{}, principal)))
	})
}

func (s *Service) RegisterRoutes(r chi.Router) {
	r.Post("/auth/challenges", s.handleCreateChallenge)
	r.Post("/auth/challenges/verify", s.handleVerifyChallenge)
	r.Post("/auth/password", s.handlePasswordLogin)
	r.Post("/auth/register/request", s.handleRegisterRequest)
	r.Post("/auth/register/verify", s.handleRegisterVerify)
	r.Post("/auth/google/exchange", s.handleGoogleExchange)
	r.Get("/session", s.handleSession)
	r.Post("/auth/logout", s.handleLogout)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, destination any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return errors.New("request body must contain one JSON value")
	}
	return nil
}

func (s *Service) handleCreateChallenge(w http.ResponseWriter, r *http.Request) {
	var input challengeRequest
	if err := decodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_REQUEST_INVALID", "Invalid authentication request")
		return
	}
	email, err := normalizeEmail(input.Email)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_EMAIL_INVALID", "Enter a valid email address")
		return
	}

	var recent int
	windowStart := s.now().UTC().Add(-s.config.RateWindow)
	if err := s.db.QueryRow(r.Context(), `
		SELECT count(*)
		FROM auth_challenges
		WHERE email_normalized = $1 AND created_at >= $2`, email, windowStart,
	).Scan(&recent); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if recent >= s.config.RateLimit {
		w.Header().Set("Retry-After", "900")
		httpx.WriteError(w, r, http.StatusTooManyRequests, "AUTH_RATE_LIMITED", "Too many sign-in requests. Try again later")
		return
	}

	token, err := randomToken()
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	now := s.now().UTC()
	expiresAt := now.Add(s.config.ChallengeTTL)
	_, err = s.db.Exec(r.Context(), `
		INSERT INTO auth_challenges(purpose, email_normalized, token_hash, expires_at, requested_ip_hash, created_at)
		VALUES ('sign_in', $1, $2, $3, NULLIF($4, ''), $5)`,
		email, tokenHash(token), expiresAt, metadataHash(requestIP(r), s.config.HashPepper), now)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if s.emailSender != nil {
		message := mailer.SignInChallenge(s.config.SiteURL, token)
		message.To = email
		if s.emailSender.Send(r.Context(), message) != nil {
			_, _ = s.db.Exec(r.Context(), `DELETE FROM auth_challenges WHERE token_hash = $1 AND consumed_at IS NULL`, tokenHash(token))
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_DELIVERY_UNAVAILABLE", "The sign-in email could not be sent")
			return
		}
	} else if !s.config.DevMode {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_DELIVERY_UNAVAILABLE", "The sign-in email could not be sent")
		return
	}

	response := challengeResponse{Status: "accepted", ExpiresAt: expiresAt}
	if s.config.DevMode {
		response.DevToken = token
	}
	httpx.WriteJSON(w, http.StatusAccepted, map[string]any{"data": response})
}

func (s *Service) handleVerifyChallenge(w http.ResponseWriter, r *http.Request) {
	var input verifyRequest
	if err := decodeJSON(w, r, &input); err != nil || strings.TrimSpace(input.Token) == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_CHALLENGE_INVALID", "The sign-in link is invalid or expired")
		return
	}

	now := s.now().UTC()
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var challengeID string
	var email string
	var expiresAt time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, email_normalized, expires_at
		FROM auth_challenges
		WHERE token_hash = $1 AND purpose = 'sign_in' AND consumed_at IS NULL
		FOR UPDATE`, tokenHash(strings.TrimSpace(input.Token)),
	).Scan(&challengeID, &email, &expiresAt)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && !expiresAt.After(now) {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_CHALLENGE_INVALID", "The sign-in link is invalid or expired")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}

	user, status, err := scanUserForSignIn(r.Context(), tx, email, now)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if status != "active" {
		httpx.WriteError(w, r, http.StatusForbidden, "AUTH_SIGN_IN_DENIED", "Unable to sign in with this link")
		return
	}

	issued, err := s.issueSessionTx(r.Context(), tx, r, user, now, "auth.sign_in")
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE auth_challenges SET consumed_at = $2 WHERE id = $1::uuid`, challengeID, now); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}

	encodedJWT, err := s.signedSession(user, issued, now)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": verifyResponse{
		SessionToken: encodedJWT,
		ExpiresAt:    issued.ExpiresAt,
		User:         user,
		FamilyID:     issued.FamilyID,
	}})
}

func (s *Service) handlePasswordLogin(w http.ResponseWriter, r *http.Request) {
	var input passwordLoginRequest
	if err := decodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_REQUEST_INVALID", "Invalid authentication request")
		return
	}
	email, err := normalizeEmail(input.Email)
	if err != nil || strings.TrimSpace(input.Password) == "" {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_PASSWORD_INVALID", "Email or password is incorrect")
		return
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var user UserDTO
	var passwordHash string
	var status string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, email, locale, timezone, status, COALESCE(password_hash, '')
		FROM users WHERE email_normalized = $1 FOR UPDATE`, email,
	).Scan(&user.ID, &user.Email, &user.Locale, &user.Timezone, &status, &passwordHash)
	if errors.Is(err, pgx.ErrNoRows) || status != "active" || !verifyPassword(passwordHash, input.Password) {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_PASSWORD_INVALID", "Email or password is incorrect")
		return
	}
	now := s.now().UTC()
	if _, err = tx.Exec(r.Context(), `UPDATE users SET last_login_at = $2, updated_at = $2 WHERE id = $1::uuid`, user.ID, now); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	issued, err := s.issueSessionTx(r.Context(), tx, r, user, now, "auth.password_sign_in")
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	encodedJWT, err := s.signedSession(user, issued, now)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": verifyResponse{SessionToken: encodedJWT, ExpiresAt: issued.ExpiresAt, User: user, FamilyID: issued.FamilyID}})
}

func (s *Service) handleRegisterRequest(w http.ResponseWriter, r *http.Request) {
	var input challengeRequest
	if err := decodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_REQUEST_INVALID", "Invalid authentication request")
		return
	}
	email, err := normalizeEmail(input.Email)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_EMAIL_INVALID", "Enter a valid email address")
		return
	}
	var recent int
	windowStart := s.now().UTC().Add(-s.config.RateWindow)
	if err := s.db.QueryRow(r.Context(), `SELECT count(*) FROM auth_challenges WHERE email_normalized = $1 AND purpose = 'register_email' AND created_at >= $2`, email, windowStart).Scan(&recent); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if recent >= s.config.RateLimit {
		w.Header().Set("Retry-After", "900")
		httpx.WriteError(w, r, http.StatusTooManyRequests, "AUTH_RATE_LIMITED", "Too many verification requests. Try again later")
		return
	}
	code, err := randomCode()
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	now := s.now().UTC()
	expiresAt := now.Add(s.config.ChallengeTTL)
	_, _ = s.db.Exec(r.Context(), `UPDATE auth_challenges SET consumed_at = $2 WHERE email_normalized = $1 AND purpose = 'register_email' AND consumed_at IS NULL`, email, now)
	_, err = s.db.Exec(r.Context(), `
		INSERT INTO auth_challenges(purpose, email_normalized, token_hash, expires_at, requested_ip_hash, created_at)
		VALUES ('register_email', $1, $2, $3, NULLIF($4, ''), $5)`,
		email, tokenHash(email+"\x00"+code), expiresAt, metadataHash(requestIP(r), s.config.HashPepper), now)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if s.emailSender != nil {
		message := mailer.RegistrationOTP(s.config.SiteURL, code)
		message.To = email
		if s.emailSender.Send(r.Context(), message) != nil {
			_, _ = s.db.Exec(r.Context(), `DELETE FROM auth_challenges WHERE token_hash = $1 AND consumed_at IS NULL`, tokenHash(email+"\x00"+code))
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_DELIVERY_UNAVAILABLE", "The verification email could not be sent")
			return
		}
	} else if !s.config.DevMode {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_DELIVERY_UNAVAILABLE", "The verification email could not be sent")
		return
	}
	response := challengeResponse{Status: "accepted", ExpiresAt: expiresAt}
	if s.config.DevMode {
		response.DevCode = code
	}
	httpx.WriteJSON(w, http.StatusAccepted, map[string]any{"data": response})
}

func (s *Service) handleRegisterVerify(w http.ResponseWriter, r *http.Request) {
	var input registrationVerifyRequest
	if err := decodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_REQUEST_INVALID", "Invalid registration request")
		return
	}
	email, err := normalizeEmail(input.Email)
	if err != nil || len(strings.TrimSpace(input.Code)) != 6 {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_REGISTRATION_CODE_INVALID", "Enter the six-digit verification code")
		return
	}
	passwordHash, err := hashPassword(input.Password)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_PASSWORD_WEAK", "Password must contain 8 to 72 characters")
		return
	}
	now := s.now().UTC()
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var challengeID string
	var expiresAt time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, expires_at FROM auth_challenges
		WHERE email_normalized = $1 AND token_hash = $2 AND purpose = 'register_email' AND consumed_at IS NULL
		FOR UPDATE`, email, tokenHash(email+"\x00"+strings.TrimSpace(input.Code))).Scan(&challengeID, &expiresAt)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && !expiresAt.After(now) {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_REGISTRATION_CODE_INVALID", "The verification code is invalid or expired")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	var existingID string
	err = tx.QueryRow(r.Context(), `SELECT id::text FROM users WHERE email_normalized = $1 FOR UPDATE`, email).Scan(&existingID)
	if err == nil {
		httpx.WriteError(w, r, http.StatusConflict, "AUTH_EMAIL_EXISTS", "This email is already registered. Sign in instead")
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	var user UserDTO
	err = tx.QueryRow(r.Context(), `
		INSERT INTO users(email, email_normalized, password_hash, email_verified_at, last_login_at)
		VALUES ($1, $1, $2, $3, $3)
		RETURNING id::text, email, locale, timezone`, email, passwordHash, now,
	).Scan(&user.ID, &user.Email, &user.Locale, &user.Timezone)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	issued, err := s.issueSessionTx(r.Context(), tx, r, user, now, "auth.register")
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE auth_challenges SET consumed_at = $2 WHERE id = $1::uuid`, challengeID, now); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	encodedJWT, err := s.signedSession(user, issued, now)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": verifyResponse{SessionToken: encodedJWT, ExpiresAt: issued.ExpiresAt, User: user, FamilyID: issued.FamilyID}})
}

func (s *Service) handleGoogleExchange(w http.ResponseWriter, r *http.Request) {
	var input googleExchangeRequest
	if err := decodeJSON(w, r, &input); err != nil || strings.TrimSpace(input.Code) == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_GOOGLE_REQUEST_INVALID", "Google sign-in request is invalid")
		return
	}
	profile, err := s.exchangeGoogleCode(r.Context(), input.Code, input.RedirectURI)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadGateway, "AUTH_GOOGLE_UNAVAILABLE", "Google sign-in could not be completed")
		return
	}
	email, err := normalizeEmail(profile.Email)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "AUTH_EMAIL_INVALID", "Google did not return a valid email address")
		return
	}
	now := s.now().UTC()
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var user UserDTO
	var status string
	err = tx.QueryRow(r.Context(), `
		SELECT u.id::text, u.email, u.locale, u.timezone, u.status
		FROM auth_identities i JOIN users u ON u.id = i.user_id
		WHERE i.provider = 'google' AND i.provider_subject = $1 FOR UPDATE`, profile.Subject,
	).Scan(&user.ID, &user.Email, &user.Locale, &user.Timezone, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(r.Context(), `SELECT id::text, email, locale, timezone, status FROM users WHERE email_normalized = $1 FOR UPDATE`, email).Scan(&user.ID, &user.Email, &user.Locale, &user.Timezone, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			err = tx.QueryRow(r.Context(), `INSERT INTO users(email, email_normalized, email_verified_at, last_login_at) VALUES ($1, $1, $2, $2) RETURNING id::text, email, locale, timezone, status`, email, now).Scan(&user.ID, &user.Email, &user.Locale, &user.Timezone, &status)
		}
		if err == nil {
			profileJSON, _ := json.Marshal(profile)
			_, err = tx.Exec(r.Context(), `INSERT INTO auth_identities(user_id, provider, provider_subject, email_verified, profile_json) VALUES ($1::uuid, 'google', $2, true, $3::jsonb) ON CONFLICT (provider, provider_subject) DO NOTHING`, user.ID, profile.Subject, profileJSON)
		}
	}
	if err != nil || status != "active" {
		httpx.WriteError(w, r, http.StatusForbidden, "AUTH_GOOGLE_DENIED", "This Google account cannot sign in")
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE users SET email_verified_at = COALESCE(email_verified_at, $2), last_login_at = $2, updated_at = $2 WHERE id = $1::uuid`, user.ID, now); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	issued, err := s.issueSessionTx(r.Context(), tx, r, user, now, "auth.google_sign_in")
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	encodedJWT, err := s.signedSession(user, issued, now)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": verifyResponse{SessionToken: encodedJWT, ExpiresAt: issued.ExpiresAt, User: user, FamilyID: issued.FamilyID}})
}

func (s *Service) handleSession(w http.ResponseWriter, r *http.Request) {
	principal, err := s.AuthenticateRequest(r)
	if err != nil {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"user": principal.User}})
}

func (s *Service) handleLogout(w http.ResponseWriter, r *http.Request) {
	principal, err := s.AuthenticateRequest(r)
	if err != nil {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	now := s.now().UTC()
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, err = tx.Exec(r.Context(), `
		UPDATE auth_sessions
		SET revoked_at = $2, revoke_reason = 'user_logout'
		WHERE id = $1::uuid AND revoked_at IS NULL`, principal.SessionID, now); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO audit_events(actor_user_id, action, resource_type, resource_id, request_id, outcome)
		VALUES ($1::uuid, 'auth.logout', 'auth_session', $2, $3, 'succeeded')`,
		principal.User.ID, principal.SessionID, middleware.GetReqID(r.Context())); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "AUTH_SERVICE_UNAVAILABLE", "Authentication is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]string{"status": "signed_out"}})
}
