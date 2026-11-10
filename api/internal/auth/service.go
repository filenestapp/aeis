package auth

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/mailer"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	db                 *pgxpool.Pool
	config             Config
	familyBootstrapper FamilyBootstrapper
	emailSender        mailer.Sender
	now                func() time.Time
}

type FamilyBootstrapper interface {
	EnsureForUser(ctx context.Context, tx pgx.Tx, userID, locale, timezone string, now time.Time) (familyID string, created bool, err error)
}

type UserDTO struct {
	ID       string `json:"id"`
	Email    string `json:"email"`
	Locale   string `json:"locale"`
	Timezone string `json:"timezone"`
}

type Principal struct {
	User      UserDTO
	SessionID string
	JWTID     string
}

type issuedSession struct {
	SessionID string
	JWTID     string
	FamilyID  string
	ExpiresAt time.Time
}

func NewService(db *pgxpool.Pool, config Config, familyBootstrapper ...FamilyBootstrapper) (*Service, error) {
	normalized, err := config.normalized()
	if err != nil {
		return nil, err
	}
	service := &Service{db: db, config: normalized, now: time.Now, emailSender: normalized.EmailSender}
	if len(familyBootstrapper) > 0 {
		service.familyBootstrapper = familyBootstrapper[0]
	}
	return service, nil
}

func normalizeEmail(value string) (string, error) {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" || len(trimmed) > 254 {
		return "", errors.New("invalid email")
	}
	address, err := mail.ParseAddress(trimmed)
	if err != nil || !strings.EqualFold(address.Address, trimmed) {
		return "", errors.New("invalid email")
	}
	return strings.ToLower(address.Address), nil
}

func bearerToken(r *http.Request) string {
	header := strings.TrimSpace(r.Header.Get("Authorization"))
	const prefix = "Bearer "
	if len(header) <= len(prefix) || !strings.EqualFold(header[:len(prefix)], prefix) {
		return ""
	}
	return strings.TrimSpace(header[len(prefix):])
}

func requestIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func (s *Service) authenticate(ctx context.Context, encodedJWT string) (*Principal, error) {
	claims, err := s.parseSessionJWT(encodedJWT)
	if err != nil {
		return nil, err
	}

	var principal Principal
	var status string
	err = s.db.QueryRow(ctx, `
		SELECT u.id::text, u.email, u.locale, u.timezone, u.status
		FROM auth_sessions session
		JOIN users u ON u.id = session.user_id
		WHERE session.id = $1::uuid
		  AND session.user_id = $2::uuid
		  AND session.jti_hash = $3
		  AND session.revoked_at IS NULL
		  AND session.expires_at > now()`,
		claims.SessionID, claims.Subject, tokenHash(claims.ID),
	).Scan(&principal.User.ID, &principal.User.Email, &principal.User.Locale, &principal.User.Timezone, &status)
	if err != nil || status != "active" {
		return nil, errors.New("session is not active")
	}
	principal.SessionID = claims.SessionID
	principal.JWTID = claims.ID

	_, _ = s.db.Exec(ctx, `
		UPDATE auth_sessions
		SET last_seen_at = now()
		WHERE id = $1::uuid AND last_seen_at < now() - interval '5 minutes'`, claims.SessionID)
	return &principal, nil
}

func (s *Service) AuthenticateRequest(r *http.Request) (*Principal, error) {
	return s.authenticate(r.Context(), bearerToken(r))
}

func scanUserForSignIn(ctx context.Context, tx pgx.Tx, email string, now time.Time) (UserDTO, string, error) {
	var user UserDTO
	var status string
	err := tx.QueryRow(ctx, `
		SELECT id::text, email, locale, timezone, status
		FROM users
		WHERE email_normalized = $1
		FOR UPDATE`, email,
	).Scan(&user.ID, &user.Email, &user.Locale, &user.Timezone, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO users(email, email_normalized, email_verified_at, last_login_at)
			VALUES ($1, $1, $2, $2)
			RETURNING id::text, email, locale, timezone, status`, email, now,
		).Scan(&user.ID, &user.Email, &user.Locale, &user.Timezone, &status)
		return user, status, err
	}
	if err != nil {
		return UserDTO{}, "", err
	}
	if status == "active" {
		_, err = tx.Exec(ctx, `
			UPDATE users
			SET email_verified_at = COALESCE(email_verified_at, $2), last_login_at = $2, updated_at = $2
			WHERE id = $1::uuid`, user.ID, now)
	}
	return user, status, err
}

func (s *Service) issueSessionTx(ctx context.Context, tx pgx.Tx, request *http.Request, user UserDTO, now time.Time, auditAction string) (issuedSession, error) {
	var issued issuedSession
	if s.familyBootstrapper != nil {
		familyID, familyCreated, err := s.familyBootstrapper.EnsureForUser(ctx, tx, user.ID, user.Locale, user.Timezone, now)
		if err != nil {
			return issued, err
		}
		issued.FamilyID = familyID
		if familyCreated {
			if _, err := tx.Exec(ctx, `
				INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome)
				VALUES ($1::uuid, $2::uuid, 'family.auto_create', 'family', $2, $3, 'succeeded')`,
				user.ID, familyID, middleware.GetReqID(ctx)); err != nil {
				return issued, err
			}
		}
	}
	jwtID, err := randomToken()
	if err != nil {
		return issued, errors.New("unable to create session identifier")
	}
	issued.JWTID = jwtID
	issued.ExpiresAt = now.Add(s.config.SessionTTL)
	if err := tx.QueryRow(ctx, `
		INSERT INTO auth_sessions(user_id, jti_hash, expires_at, user_agent_hash, ip_hash, created_at, last_seen_at)
		VALUES ($1::uuid, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, $6)
		RETURNING id::text`, user.ID, tokenHash(issued.JWTID), issued.ExpiresAt,
		metadataHash(request.UserAgent(), s.config.HashPepper), metadataHash(requestIP(request), s.config.HashPepper), now,
	).Scan(&issued.SessionID); err != nil {
		return issued, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO audit_events(actor_user_id, action, resource_type, resource_id, request_id, outcome)
		VALUES ($1::uuid, $2, 'auth_session', $3, $4, 'succeeded')`,
		user.ID, auditAction, issued.SessionID, middleware.GetReqID(ctx)); err != nil {
		return issued, err
	}
	return issued, nil
}

func (s *Service) signedSession(user UserDTO, issued issuedSession, now time.Time) (string, error) {
	return s.signSessionJWT(user.ID, issued.SessionID, issued.JWTID, now, issued.ExpiresAt)
}
