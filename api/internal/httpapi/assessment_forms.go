package httpapi

import (
	"context"
	"errors"
	"net/http"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

type assessmentFormSelection struct {
	ID              string
	CurriculumID    string
	Subject         string
	Grade           string
	FormKind        string
	Title           string
	Mode            string
	Version         int
	QuestionCount   int
	TotalMarks      float64
	DurationMinutes int
	ContentHash     string
}

func (a *API) listAssessmentForms(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	family, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, false)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
		return
	}
	rows, err := a.db.Query(r.Context(), `
		SELECT af.id::text,c.subject,c.grade,ap.form_kind,ap.title,af.mode,af.version,
		       count(afi.question_version_id)::int,af.total_marks::float8,af.duration_minutes,af.content_hash
		FROM assessment_forms af
		JOIN assessment_papers ap ON ap.id=af.assessment_paper_id
		JOIN curricula c ON c.id=ap.curriculum_id
		JOIN assessment_form_items afi ON afi.assessment_form_id=af.id
		WHERE af.status='published' AND ap.status='published' AND ap.rights_status='approved'
		  AND af.mode='online' AND c.status='published'
		  AND c.stage=(SELECT current_stage FROM students WHERE id=$1::uuid AND family_id=$2::uuid)
		GROUP BY af.id,c.subject,c.grade,ap.form_kind,ap.title,af.mode,af.version,af.total_marks,af.duration_minutes,af.content_hash
		ORDER BY c.subject, ap.form_kind, af.version DESC`, studentID, family.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
		return
	}
	defer rows.Close()
	forms := []AssessmentFormDTO{}
	for rows.Next() {
		var form AssessmentFormDTO
		if err := rows.Scan(&form.ID, &form.Subject, &form.Grade, &form.FormKind, &form.Title, &form.Mode, &form.Version, &form.QuestionCount, &form.TotalMarks, &form.DurationMinutes, &form.ContentHash); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
			return
		}
		forms = append(forms, form)
	}
	if err := rows.Err(); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": forms})
}

func loadAssessmentForm(ctx context.Context, queryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, formID, studentID, familyID string) (assessmentFormSelection, error) {
	var form assessmentFormSelection
	err := queryer.QueryRow(ctx, `
		SELECT af.id::text,ap.curriculum_id::text,c.subject,c.grade,ap.form_kind,ap.title,af.mode,af.version,
		       count(afi.question_version_id)::int,af.total_marks::float8,af.duration_minutes,af.content_hash
		FROM assessment_forms af
		JOIN assessment_papers ap ON ap.id=af.assessment_paper_id
		JOIN curricula c ON c.id=ap.curriculum_id
		JOIN assessment_form_items afi ON afi.assessment_form_id=af.id
		WHERE af.id=$1::uuid AND af.status='published' AND ap.status='published' AND ap.rights_status='approved'
		  AND c.status='published' AND c.stage=(SELECT current_stage FROM students WHERE id=$2::uuid AND family_id=$3::uuid)
		GROUP BY af.id,ap.curriculum_id,c.subject,c.grade,ap.form_kind,ap.title,af.mode,af.version,af.total_marks,af.duration_minutes,af.content_hash`, formID, studentID, familyID).Scan(
		&form.ID, &form.CurriculumID, &form.Subject, &form.Grade, &form.FormKind, &form.Title, &form.Mode, &form.Version,
		&form.QuestionCount, &form.TotalMarks, &form.DurationMinutes, &form.ContentHash)
	if err != nil {
		return form, err
	}
	var valid bool
	err = queryer.QueryRow(ctx, `SELECT count(*)>0 AND sum(afi.marks)=$2 AND bool_and(q.curriculum_id=$3::uuid AND qv.publish_state='published' AND afi.marks=qv.max_score AND COALESCE(cr.status='active',false) AND (cr.expires_at IS NULL OR cr.expires_at>now()))
 FROM assessment_form_items afi JOIN question_versions qv ON qv.id=afi.question_version_id JOIN questions q ON q.id=qv.question_id LEFT JOIN content_rights cr ON cr.question_version_id=qv.id WHERE afi.assessment_form_id=$1::uuid`, formID, form.TotalMarks, form.CurriculumID).Scan(&valid)
	if err == nil && !valid {
		return form, pgx.ErrNoRows
	}
	return form, err
}
