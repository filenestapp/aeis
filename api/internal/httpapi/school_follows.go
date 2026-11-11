package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// FollowedSchoolDTO is one school a signed-in parent follows.
type FollowedSchoolDTO struct {
	Slug      string `json:"slug"`
	Name      string `json:"name"`
	Level     string `json:"level"`
	CreatedAt string `json:"createdAt"`
}

// SchoolFollowsDTO lists followed schools and whether reminder emails are on.
type SchoolFollowsDTO struct {
	Schools          []FollowedSchoolDTO `json:"schools"`
	RemindersEnabled bool                `json:"remindersEnabled"`
}

const maxFollowedSchools = 30

func (a *API) registerSchoolFollowRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/school-follows", a.listSchoolFollows)
	r.With(authService.RequireSession).Put("/school-follows/{slug}", a.followSchool)
	r.With(authService.RequireSession).Delete("/school-follows/{slug}", a.unfollowSchool)
}

func (a *API) schoolFollows(r *http.Request, userID, familyID string) (SchoolFollowsDTO, error) {
	result := SchoolFollowsDTO{Schools: []FollowedSchoolDTO{}}
	rows, err := a.db.Query(r.Context(), `
		SELECT i.slug, i.canonical_name, i.level, to_char(f.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
		FROM school_follows f
		JOIN institutions i ON i.id = f.institution_id
		WHERE f.user_id = $1::uuid
		ORDER BY f.created_at DESC`, userID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var school FollowedSchoolDTO
		if err := rows.Scan(&school.Slug, &school.Name, &school.Level, &school.CreatedAt); err != nil {
			return result, err
		}
		result.Schools = append(result.Schools, school)
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	err = a.db.QueryRow(r.Context(), `
		SELECT COALESCE((SELECT enabled FROM notification_preferences
		                 WHERE family_id = $1::uuid AND user_id = $2::uuid AND student_id IS NULL
		                   AND event_type = 'plan_deadline' AND channel = 'email'), false)`, familyID, userID).Scan(&result.RemindersEnabled)
	return result, err
}

func (a *API) listSchoolFollows(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	result, err := a.schoolFollows(r, principal.User.ID, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": result})
}

// followSchool is idempotent. Following is the explicit opt-in to admission
// reminder emails, so it switches them on unless the user already chose a
// setting for them.
func (a *API) followSchool(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var institutionID int64
	if err := tx.QueryRow(r.Context(), `SELECT id FROM institutions WHERE slug = $1`, slug).Scan(&institutionID); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "FOLLOW_SCHOOL_NOT_FOUND", "School was not found")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	var count int
	if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM school_follows WHERE user_id = $1::uuid AND institution_id <> $2`, principal.User.ID, institutionID).Scan(&count); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	if count >= maxFollowedSchools {
		httpx.WriteError(w, r, http.StatusConflict, "FOLLOW_LIMIT_REACHED", "You can follow up to 30 schools")
		return
	}
	if _, err := tx.Exec(r.Context(), `
		INSERT INTO school_follows(user_id, family_id, institution_id) VALUES ($1::uuid, $2::uuid, $3)
		ON CONFLICT (user_id, institution_id) DO UPDATE SET family_id = excluded.family_id`, principal.User.ID, currentFamily.ID, institutionID); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	if _, err := tx.Exec(r.Context(), `
		INSERT INTO notification_preferences(family_id, user_id, event_type, channel, enabled)
		VALUES ($1::uuid, $2::uuid, 'plan_deadline', 'email', true)
		ON CONFLICT (family_id, user_id, event_type, channel) WHERE student_id IS NULL DO NOTHING`, currentFamily.ID, principal.User.ID); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	result, err := a.schoolFollows(r, principal.User.ID, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": result})
}

func (a *API) unfollowSchool(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	if _, err := a.db.Exec(r.Context(), `
		DELETE FROM school_follows f USING institutions i
		WHERE f.institution_id = i.id AND f.user_id = $1::uuid AND i.slug = $2`, principal.User.ID, slug); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	result, err := a.schoolFollows(r, principal.User.ID, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "FOLLOW_SERVICE_UNAVAILABLE", "Followed schools are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": result})
}
