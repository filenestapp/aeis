package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

type SavedComparisonDTO struct {
	ID          string   `json:"id"`
	StudentID   *string  `json:"studentId,omitempty"`
	Title       string   `json:"title"`
	SchoolSlugs []string `json:"schoolSlugs"`
	CreatedAt   string   `json:"createdAt"`
	UpdatedAt   string   `json:"updatedAt"`
}

type savedComparisonRequest struct {
	StudentID   string   `json:"studentId,omitempty"`
	Title       string   `json:"title,omitempty"`
	SchoolSlugs []string `json:"schoolSlugs"`
}

func (a *API) registerComparisonRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/comparisons", a.listSavedComparisons)
	r.With(authService.RequireSession).Post("/comparisons", a.createSavedComparison)
	r.With(authService.RequireSession).Delete("/comparisons/{comparisonId}", a.deleteSavedComparison)
}

func validateSavedComparison(input savedComparisonRequest) (savedComparisonRequest, error) {
	if len(input.SchoolSlugs) < 2 || len(input.SchoolSlugs) > 3 {
		return input, errors.New("schoolSlugs must contain two or three schools")
	}
	seen := make(map[string]struct{}, len(input.SchoolSlugs))
	for index, slug := range input.SchoolSlugs {
		slug = strings.TrimSpace(slug)
		if slug == "" || len(slug) > 180 {
			return input, errors.New("schoolSlugs contains an invalid slug")
		}
		if _, exists := seen[slug]; exists {
			return input, errors.New("schoolSlugs must be unique")
		}
		seen[slug] = struct{}{}
		input.SchoolSlugs[index] = slug
	}
	input.StudentID = strings.TrimSpace(input.StudentID)
	input.Title = strings.TrimSpace(input.Title)
	if input.Title == "" {
		input.Title = "School comparison"
	}
	if len([]rune(input.Title)) > 200 {
		return input, errors.New("title is too long")
	}
	return input, nil
}

func (a *API) comparisonFamily(ctx context.Context, userID, studentID string, write bool) (family.FamilyDTO, error) {
	if studentID != "" {
		return a.planningMembership(ctx, userID, studentID, write)
	}
	return a.planningFamily(ctx, userID)
}

func (a *API) createSavedComparison(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input savedComparisonRequest
	if err := planningDecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "COMPARISON_REQUEST_INVALID", "Comparison request is invalid")
		return
	}
	input, err := validateSavedComparison(input)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "COMPARISON_REQUEST_INVALID", "Comparison request is invalid")
		return
	}
	currentFamily, err := a.comparisonFamily(r.Context(), principal.User.ID, input.StudentID, true)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if errors.Is(err, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "COMPARISON_WRITE_DENIED", "You do not have permission to save this comparison")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "comparisons.create:" + input.StudentID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if writePlanningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	if planningReplay(w, r, tx, replay) {
		return
	}
	var institutionCount int
	if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM institutions WHERE slug = ANY($1::text[])`, input.SchoolSlugs).Scan(&institutionCount); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	if institutionCount != len(input.SchoolSlugs) {
		httpx.WriteError(w, r, http.StatusNotFound, "COMPARISON_SCHOOL_NOT_FOUND", "One or more schools were not found")
		return
	}
	comparison, err := insertSavedComparison(r.Context(), tx, currentFamily.ID, input.StudentID, input.Title, input.SchoolSlugs, principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	response := map[string]any{"data": comparison}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusCreated, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, response)
}

func insertSavedComparison(ctx context.Context, tx pgx.Tx, familyID, studentID, title string, schoolSlugs []string, userID string) (SavedComparisonDTO, error) {
	var comparison SavedComparisonDTO
	var studentIDValue *string
	if studentID != "" {
		studentIDValue = &studentID
	}
	if err := tx.QueryRow(ctx, `
		INSERT INTO saved_comparisons(family_id, student_id, title, school_slugs, created_by_user_id)
		VALUES ($1::uuid, NULLIF($2, '')::uuid, $3, $4::text[], $5::uuid)
		RETURNING id::text, student_id::text, title, school_slugs, created_at::text, updated_at::text`, familyID, studentID, title, schoolSlugs, userID).Scan(&comparison.ID, &studentIDValue, &comparison.Title, &comparison.SchoolSlugs, &comparison.CreatedAt, &comparison.UpdatedAt); err != nil {
		return SavedComparisonDTO{}, err
	}
	comparison.StudentID = studentIDValue
	return comparison, nil
}

func (a *API) listSavedComparisons(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	rows, err := a.db.Query(r.Context(), `
		SELECT id::text, student_id::text, title, school_slugs, created_at::text, updated_at::text
		FROM saved_comparisons WHERE family_id = $1::uuid ORDER BY updated_at DESC`, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	defer rows.Close()
	comparisons := make([]SavedComparisonDTO, 0)
	for rows.Next() {
		var comparison SavedComparisonDTO
		if err := rows.Scan(&comparison.ID, &comparison.StudentID, &comparison.Title, &comparison.SchoolSlugs, &comparison.CreatedAt, &comparison.UpdatedAt); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
			return
		}
		comparisons = append(comparisons, comparison)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": comparisons})
}

func (a *API) deleteSavedComparison(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	command, err := a.db.Exec(r.Context(), `DELETE FROM saved_comparisons WHERE id = $1::uuid AND family_id = $2::uuid`, chi.URLParam(r, "comparisonId"), currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COMPARISON_SERVICE_UNAVAILABLE", "Comparison service is temporarily unavailable")
		return
	}
	if command.RowsAffected() == 0 {
		httpx.WriteError(w, r, http.StatusNotFound, "COMPARISON_NOT_FOUND", "Saved comparison was not found")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"deleted": true}})
}
