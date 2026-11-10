package family

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/mailer"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const defaultFamilyName = "My Family"

type Service struct {
	db                *pgxpool.Pool
	emailSender       mailer.Sender
	siteURL           string
	exposeInviteToken bool
}

type FamilyDTO struct {
	ID            string `json:"id"`
	DisplayName   string `json:"displayName"`
	IsDefaultName bool   `json:"isDefaultName"`
	Locale        string `json:"locale"`
	Timezone      string `json:"timezone"`
	Role          string `json:"role"`
	MemberCount   int    `json:"memberCount"`
}

func NewService(db *pgxpool.Pool) *Service {
	return &Service{db: db, siteURL: "http://localhost:3000", exposeInviteToken: true}
}

// ConfigureMailer enables production invitation delivery. The raw token is
// exposed only when explicitly requested for local development.
func (s *Service) ConfigureMailer(sender mailer.Sender, siteURL string, exposeInviteToken bool) {
	s.emailSender = sender
	if siteURL != "" {
		s.siteURL = strings.TrimRight(strings.TrimSpace(siteURL), "/")
	}
	s.exposeInviteToken = exposeInviteToken
}

func (s *Service) EnsureForUser(ctx context.Context, tx pgx.Tx, userID, locale, timezone string, now time.Time) (string, bool, error) {
	var familyID string
	err := tx.QueryRow(ctx, `
		SELECT fm.family_id::text
		FROM family_memberships fm
		JOIN families f ON f.id = fm.family_id
		JOIN users u ON u.id = fm.user_id
		WHERE fm.user_id = $1::uuid AND fm.status = 'active' AND f.status = 'active'
		ORDER BY (fm.family_id = u.current_family_id) DESC, (fm.role = 'family_owner') DESC, fm.created_at
		LIMIT 1`, userID,
	).Scan(&familyID)
	if err == nil {
		return familyID, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", false, err
	}

	err = tx.QueryRow(ctx, `
		INSERT INTO families(owner_user_id, display_name, locale, timezone, created_at, updated_at)
		VALUES ($1::uuid, $2, $3, $4, $5, $5)
		RETURNING id::text`, userID, defaultFamilyName, locale, timezone, now,
	).Scan(&familyID)
	if err != nil {
		return "", false, err
	}
	if _, err = tx.Exec(ctx, `UPDATE users SET current_family_id = $2::uuid, updated_at = $3 WHERE id = $1::uuid`, userID, familyID, now); err != nil {
		return "", false, err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO family_memberships(family_id, user_id, role, status, accepted_at, created_at, updated_at)
		VALUES ($1::uuid, $2::uuid, 'family_owner', 'active', $3, $3, $3)`, familyID, userID, now)
	if err != nil {
		return "", false, err
	}
	return familyID, true, nil
}

func (s *Service) Current(ctx context.Context, userID string) (FamilyDTO, error) {
	return currentWithQueryer(ctx, s.db, userID)
}

type rowQueryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func currentWithQueryer(ctx context.Context, queryer rowQueryer, userID string) (FamilyDTO, error) {
	var family FamilyDTO
	err := queryer.QueryRow(ctx, `
		SELECT f.id::text, f.display_name, f.display_name = $2, f.locale, f.timezone, fm.role,
		       (SELECT count(*)::int FROM family_memberships members
		        WHERE members.family_id = f.id AND members.status = 'active')
		FROM family_memberships fm
		JOIN families f ON f.id = fm.family_id
		JOIN users u ON u.id = fm.user_id
		WHERE fm.user_id = $1::uuid AND fm.status = 'active' AND f.status = 'active'
		ORDER BY (fm.family_id = u.current_family_id) DESC, (fm.role = 'family_owner') DESC, fm.created_at
		LIMIT 1`, userID, defaultFamilyName,
	).Scan(&family.ID, &family.DisplayName, &family.IsDefaultName, &family.Locale, &family.Timezone, &family.Role, &family.MemberCount)
	return family, err
}
