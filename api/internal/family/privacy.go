package family

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
)

const (
	dataJobExport        = "export"
	dataJobDeleteFamily  = "delete_family"
	dataJobDeleteStudent = "delete_student"
)

type DataJobDTO struct {
	ID         string          `json:"id"`
	FamilyID   *string         `json:"familyId,omitempty"`
	JobType    string          `json:"jobType"`
	Status     string          `json:"status"`
	Result     json.RawMessage `json:"result,omitempty"`
	ErrorCode  *string         `json:"errorCode,omitempty"`
	StartedAt  *time.Time      `json:"startedAt,omitempty"`
	FinishedAt *time.Time      `json:"finishedAt,omitempty"`
	CreatedAt  time.Time       `json:"createdAt"`
	UpdatedAt  time.Time       `json:"updatedAt"`
}

type dataJobRequest struct {
	Type         string `json:"type"`
	StudentID    string `json:"studentId,omitempty"`
	Confirmation string `json:"confirmation,omitempty"`
}

func (s *Service) registerPrivacyRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/families/{familyId}/data-jobs", s.handleListDataJobs)
	r.With(authService.RequireSession).Post("/families/{familyId}/data-jobs", s.handleCreateDataJob)
	r.With(authService.RequireSession).Get("/families/{familyId}/data-jobs/{jobId}", s.handleGetFamilyDataJob)
	r.With(authService.RequireSession).Get("/data-jobs/{jobId}", s.handleGetDataJob)
}

func (s *Service) handleListDataJobs(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := chi.URLParam(r, "familyId")
	if _, err := s.familyOwner(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyAccessDenied) {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can manage privacy jobs")
		return
	} else if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	jobs, err := s.listDataJobs(r.Context(), familyID)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": jobs})
}

func (s *Service) handleCreateDataJob(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := chi.URLParam(r, "familyId")
	if _, err := s.familyOwner(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyAccessDenied) {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can manage privacy jobs")
		return
	} else if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Family information is temporarily unavailable")
		return
	}
	var input dataJobRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		familyCollaborationError(w, r, http.StatusBadRequest, "DATA_JOB_REQUEST_INVALID", "Privacy job request is invalid")
		return
	}
	input.Type = strings.TrimSpace(input.Type)
	input.StudentID = strings.ToLower(strings.TrimSpace(input.StudentID))
	input.Confirmation = strings.TrimSpace(input.Confirmation)
	if input.Type != dataJobExport && input.Type != dataJobDeleteFamily && input.Type != dataJobDeleteStudent {
		familyCollaborationError(w, r, http.StatusBadRequest, "DATA_JOB_TYPE_INVALID", "Privacy job type is invalid")
		return
	}
	if input.Type == dataJobDeleteFamily && input.Confirmation != "DELETE FAMILY" {
		familyCollaborationError(w, r, http.StatusBadRequest, "DATA_JOB_CONFIRMATION_REQUIRED", "Type DELETE FAMILY to confirm this action")
		return
	}
	if input.Type == dataJobDeleteStudent && (input.Confirmation != "DELETE STUDENT" || len(input.StudentID) != 36) {
		familyCollaborationError(w, r, http.StatusBadRequest, "DATA_JOB_CONFIRMATION_REQUIRED", "Type DELETE STUDENT and select a valid student")
		return
	}
	canonical, _ := json.Marshal(input)
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "families.data-job:" + familyID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonical))
	if errors.Is(err, idempotency.ErrKeyInvalid) {
		familyCollaborationError(w, r, http.StatusBadRequest, "IDEMPOTENCY_KEY_INVALID", "A valid Idempotency-Key header is required")
		return
	}
	if errors.Is(err, idempotency.ErrKeyReused) {
		familyCollaborationError(w, r, http.StatusConflict, "IDEMPOTENCY_KEY_REUSED", "The Idempotency-Key was already used for a different request")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	if replay != nil {
		var payload any
		if json.Unmarshal(replay.Body, &payload) != nil || tx.Commit(r.Context()) != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
			return
		}
		httpx.WriteJSON(w, replay.Status, payload)
		return
	}
	if input.Type == dataJobDeleteStudent {
		var exists bool
		if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM students WHERE id = $1::uuid AND family_id = $2::uuid AND status <> 'deleted')`, input.StudentID, familyID).Scan(&exists); err != nil {
			familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
			return
		}
		if !exists {
			familyCollaborationError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
			return
		}
	}
	var job DataJobDTO
	jobSeed := []byte(`{}`)
	if input.Type == dataJobDeleteStudent {
		jobSeed = mustJSON(map[string]any{"studentId": input.StudentID})
	}
	err = tx.QueryRow(r.Context(), `
		INSERT INTO data_jobs(family_id, requested_by_user_id, job_type, status, result_json)
		VALUES ($1::uuid, $2::uuid, $3, 'queued', $4::jsonb)
		RETURNING id::text, family_id::text, job_type, status, result_json, error_code, started_at, finished_at, created_at, updated_at`, familyID, principal.User.ID, input.Type, jobSeed).Scan(
		&job.ID, &job.FamilyID, &job.JobType, &job.Status, &job.Result, &job.ErrorCode, &job.StartedAt, &job.FinishedAt, &job.CreatedAt, &job.UpdatedAt)
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	response := map[string]any{"data": job}
	if _, err = tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'privacy.job_requested', 'data_job', $3, $4, 'succeeded', $5::jsonb)`, principal.User.ID, familyID, job.ID, middleware.GetReqID(r.Context()), mustJSON(map[string]any{"type": input.Type})); err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusAccepted, response); err != nil || tx.Commit(r.Context()) != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	// The first implementation runs the bounded job synchronously. The job row
	// remains durable, so a queue worker can replace this call without changing
	// the API contract.
	_ = s.runDataJob(r.Context(), job.ID)
	if latest, err := s.dataJobForUser(r.Context(), principal.User.ID, job.ID); err == nil {
		httpx.WriteJSON(w, http.StatusAccepted, map[string]any{"data": latest})
		return
	}
	httpx.WriteJSON(w, http.StatusAccepted, response)
}

func (s *Service) handleGetFamilyDataJob(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	familyID := chi.URLParam(r, "familyId")
	if _, err := s.familyOwner(r.Context(), principal.User.ID, familyID); errors.Is(err, errFamilyAccessDenied) {
		familyCollaborationError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can read privacy jobs")
		return
	} else if errors.Is(err, errFamilyNotFound) {
		familyCollaborationError(w, r, http.StatusNotFound, "FAMILY_NOT_FOUND", "Family was not found")
		return
	} else if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	job, err := s.dataJobForFamily(r.Context(), familyID, chi.URLParam(r, "jobId"))
	if errors.Is(err, pgx.ErrNoRows) {
		familyCollaborationError(w, r, http.StatusNotFound, "DATA_JOB_NOT_FOUND", "Privacy job was not found")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": job})
}

func (s *Service) handleGetDataJob(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		familyCollaborationError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	job, err := s.dataJobForUser(r.Context(), principal.User.ID, chi.URLParam(r, "jobId"))
	if errors.Is(err, pgx.ErrNoRows) {
		familyCollaborationError(w, r, http.StatusNotFound, "DATA_JOB_NOT_FOUND", "Privacy job was not found")
		return
	}
	if err != nil {
		familyCollaborationError(w, r, http.StatusServiceUnavailable, "FAMILY_SERVICE_UNAVAILABLE", "Privacy job information is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": job})
}

func (s *Service) listDataJobs(ctx context.Context, familyID string) ([]DataJobDTO, error) {
	rows, err := s.db.Query(ctx, `SELECT id::text, family_id::text, job_type, status, result_json, error_code, started_at, finished_at, created_at, updated_at FROM data_jobs WHERE family_id = $1::uuid ORDER BY created_at DESC`, familyID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	jobs := make([]DataJobDTO, 0)
	for rows.Next() {
		var job DataJobDTO
		if err := rows.Scan(&job.ID, &job.FamilyID, &job.JobType, &job.Status, &job.Result, &job.ErrorCode, &job.StartedAt, &job.FinishedAt, &job.CreatedAt, &job.UpdatedAt); err != nil {
			return nil, err
		}
		jobs = append(jobs, job)
	}
	return jobs, rows.Err()
}

func (s *Service) dataJobForFamily(ctx context.Context, familyID, jobID string) (DataJobDTO, error) {
	return s.scanDataJob(s.db.QueryRow(ctx, `SELECT id::text, family_id::text, job_type, status, result_json, error_code, started_at, finished_at, created_at, updated_at FROM data_jobs WHERE id = $1::uuid AND family_id = $2::uuid`, jobID, familyID))
}

func (s *Service) dataJobForUser(ctx context.Context, userID, jobID string) (DataJobDTO, error) {
	return s.scanDataJob(s.db.QueryRow(ctx, `SELECT id::text, family_id::text, job_type, status, result_json, error_code, started_at, finished_at, created_at, updated_at FROM data_jobs WHERE id = $1::uuid AND requested_by_user_id = $2::uuid`, jobID, userID))
}

type rowScanner interface {
	Scan(dest ...any) error
}

func (s *Service) scanDataJob(row rowScanner) (DataJobDTO, error) {
	var job DataJobDTO
	return job, row.Scan(&job.ID, &job.FamilyID, &job.JobType, &job.Status, &job.Result, &job.ErrorCode, &job.StartedAt, &job.FinishedAt, &job.CreatedAt, &job.UpdatedAt)
}

func (s *Service) runDataJob(ctx context.Context, jobID string) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var jobType string
	var familyID *string
	if err = tx.QueryRow(ctx, `SELECT job_type, family_id::text FROM data_jobs WHERE id = $1::uuid FOR UPDATE`, jobID).Scan(&jobType, &familyID); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `UPDATE data_jobs SET status = 'running', started_at = COALESCE(started_at, now()), updated_at = now() WHERE id = $1::uuid`, jobID); err != nil {
		return err
	}
	var result any
	if familyID == nil {
		return errors.New("privacy job has no family")
	}
	switch jobType {
	case dataJobExport:
		result, err = s.buildFamilyExport(ctx, tx, *familyID)
	case dataJobDeleteStudent:
		var studentID string
		if err = tx.QueryRow(ctx, `SELECT COALESCE((result_json ->> 'studentId'), '') FROM data_jobs WHERE id = $1::uuid`, jobID).Scan(&studentID); err == nil && studentID == "" {
			// The student id is kept in the request audit metadata; the job's
			// result is filled by the request handler below before execution.
			err = errors.New("delete student job is missing student id")
		}
		if err == nil {
			err = deleteStudentData(ctx, tx, *familyID, studentID, jobID)
			result = map[string]any{"deleted": "student", "studentId": studentID}
		}
	case dataJobDeleteFamily:
		result, err = deleteFamilyData(ctx, tx, *familyID, jobID)
	default:
		err = errors.New("unknown privacy job type")
	}
	if err != nil {
		code := "DATA_JOB_FAILED"
		_, _ = tx.Exec(ctx, `UPDATE data_jobs SET status = 'failed', error_code = $2, finished_at = now(), updated_at = now() WHERE id = $1::uuid`, jobID, code)
		if commitErr := tx.Commit(ctx); commitErr != nil {
			return commitErr
		}
		return err
	}
	if _, err = tx.Exec(ctx, `UPDATE data_jobs SET status = 'succeeded', result_json = $2::jsonb, finished_at = now(), updated_at = now() WHERE id = $1::uuid`, jobID, mustJSON(result)); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) SELECT requested_by_user_id, family_id, 'privacy.job_completed', 'data_job', id::text, NULL, 'succeeded', jsonb_build_object('type', job_type) FROM data_jobs WHERE id = $1::uuid`, jobID); err != nil {
		return err
	}
	if err = tx.Commit(ctx); err != nil {
		return err
	}
	return nil
}

func (s *Service) buildFamilyExport(ctx context.Context, tx pgx.Tx, familyID string) (map[string]any, error) {
	export := map[string]any{
		"format":     "sg-school-family-export-v1",
		"exportedAt": time.Now().UTC(),
		"familyId":   familyID,
	}
	collections := map[string]string{
		"family":                  `SELECT to_jsonb(f) FROM families f WHERE f.id = $1::uuid`,
		"memberships":             `SELECT to_jsonb(m) FROM (SELECT fm.id::text, fm.user_id::text, u.email, fm.role, fm.status, fm.scope_json, fm.accepted_at, fm.revoked_at, fm.created_at, fm.updated_at FROM family_memberships fm JOIN users u ON u.id = fm.user_id WHERE fm.family_id = $1::uuid ORDER BY fm.created_at) m`,
		"invitations":             `SELECT jsonb_build_object('id', i.id::text, 'email', i.email_normalized, 'role', i.role, 'scope', i.scope_json, 'expiresAt', i.expires_at, 'acceptedAt', i.accepted_at, 'revokedAt', i.revoked_at, 'invitedByUserId', i.invited_by_user_id::text, 'createdAt', i.created_at) FROM family_invitations i WHERE i.family_id = $1::uuid ORDER BY i.created_at`,
		"students":                `SELECT to_jsonb(s) FROM students s WHERE s.family_id = $1::uuid ORDER BY s.created_at`,
		"profileFields":           `SELECT to_jsonb(p) FROM student_profile_fields p JOIN students s ON s.id = p.student_id WHERE s.family_id = $1::uuid ORDER BY p.recorded_at`,
		"schoolEnrolments":        `SELECT to_jsonb(e) FROM student_school_enrolments e JOIN students s ON s.id = e.student_id WHERE s.family_id = $1::uuid ORDER BY e.created_at`,
		"consents":                `SELECT to_jsonb(c) FROM consents c WHERE c.family_id = $1::uuid ORDER BY c.created_at`,
		"notificationPreferences": `SELECT to_jsonb(n) FROM notification_preferences n WHERE n.family_id = $1::uuid ORDER BY n.created_at`,
		"notificationDeliveries":  `SELECT to_jsonb(n) FROM notification_deliveries n WHERE n.family_id = $1::uuid ORDER BY n.created_at`,
		"familyPreferences":       `SELECT to_jsonb(p) FROM user_family_preferences p WHERE p.family_id = $1::uuid ORDER BY p.created_at`,
		"goals":                   `SELECT to_jsonb(g) FROM education_goals g WHERE g.family_id = $1::uuid ORDER BY g.created_at`,
		"requirements":            `SELECT to_jsonb(r) FROM goal_requirements r JOIN education_goals g ON g.id = r.goal_id WHERE g.family_id = $1::uuid ORDER BY r.created_at`,
		"plans":                   `SELECT to_jsonb(p) FROM decision_plans p WHERE p.family_id = $1::uuid ORDER BY p.created_at`,
		"planVersions":            `SELECT to_jsonb(v) FROM plan_versions v JOIN decision_plans p ON p.id = v.plan_id WHERE p.family_id = $1::uuid ORDER BY v.created_at`,
		"planRecommendations":     `SELECT to_jsonb(r) FROM plan_recommendations r JOIN plan_versions v ON v.id = r.plan_version_id JOIN decision_plans p ON p.id = v.plan_id WHERE p.family_id = $1::uuid ORDER BY r.created_at`,
		"planRisks":               `SELECT to_jsonb(r) FROM plan_risks r JOIN plan_versions v ON v.id = r.plan_version_id JOIN decision_plans p ON p.id = v.plan_id WHERE p.family_id = $1::uuid ORDER BY r.created_at`,
		"decisionEvents":          `SELECT to_jsonb(e) FROM decision_events e WHERE e.family_id = $1::uuid ORDER BY e.occurred_at`,
		"gaps":                    `SELECT to_jsonb(g) FROM gaps g WHERE g.family_id = $1::uuid ORDER BY g.created_at`,
		"bottlenecks":             `SELECT to_jsonb(b) FROM bottlenecks b WHERE b.family_id = $1::uuid ORDER BY b.created_at`,
		"interventions":           `SELECT to_jsonb(i) FROM interventions i WHERE i.family_id = $1::uuid ORDER BY i.created_at`,
		"tasks":                   `SELECT to_jsonb(t) FROM tasks t WHERE t.family_id = $1::uuid ORDER BY t.created_at`,
		"taskEvidence":            `SELECT to_jsonb(e) FROM task_evidence e WHERE e.family_id = $1::uuid ORDER BY e.created_at`,
		"learningSessions":        `SELECT to_jsonb(s) FROM learning_sessions s WHERE s.family_id = $1::uuid ORDER BY s.created_at`,
		"learningAttempts":        `SELECT to_jsonb(a) FROM learning_attempts a WHERE a.family_id = $1::uuid ORDER BY a.first_seen_at`,
		"gradingRuns":             `SELECT to_jsonb(g) FROM grading_runs g WHERE g.family_id = $1::uuid ORDER BY g.created_at`,
		"masteryEvidence":         `SELECT to_jsonb(e) FROM mastery_evidence e WHERE e.family_id = $1::uuid ORDER BY e.observed_at`,
		"masterySnapshots":        `SELECT to_jsonb(s) FROM mastery_snapshots s WHERE s.family_id = $1::uuid ORDER BY s.updated_at`,
		"reviewSchedule":          `SELECT to_jsonb(s) FROM review_schedule s WHERE s.family_id = $1::uuid ORDER BY s.created_at`,
		"reviewScheduleEvents":    `SELECT to_jsonb(e) FROM review_schedule_events e WHERE e.family_id = $1::uuid ORDER BY e.created_at`,
		"gradingReviews":          `SELECT to_jsonb(r) FROM grading_reviews r WHERE r.family_id = $1::uuid ORDER BY r.created_at`,
		"gradingAppeals":          `SELECT to_jsonb(a) FROM grading_appeals a WHERE a.family_id = $1::uuid ORDER BY a.created_at`,
		"gradingProviderEvents":   `SELECT to_jsonb(e) FROM grading_provider_events e WHERE e.family_id = $1::uuid ORDER BY e.created_at`,
		"savedComparisons":        `SELECT to_jsonb(c) FROM saved_comparisons c WHERE c.family_id = $1::uuid ORDER BY c.created_at`,
	}
	for name, query := range collections {
		values, err := queryJSONRows(ctx, tx, query, familyID)
		if err != nil {
			return nil, err
		}
		if name == "family" {
			if len(values) == 0 {
				return nil, pgx.ErrNoRows
			}
			export[name] = values[0]
		} else {
			export[name] = values
		}
	}
	return export, nil
}

func queryJSONRows(ctx context.Context, tx pgx.Tx, query string, arg any) ([]map[string]any, error) {
	rows, err := tx.Query(ctx, query, arg)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	values := make([]map[string]any, 0)
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		var value map[string]any
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, err
		}
		values = append(values, value)
	}
	return values, rows.Err()
}

func deleteStudentData(ctx context.Context, tx pgx.Tx, familyID, studentID, currentJobID string) error {
	if _, err := tx.Exec(ctx, `UPDATE data_jobs SET result_json = '{}'::jsonb, updated_at = now() WHERE family_id = $1::uuid AND id <> $2::uuid AND job_type = 'export'`, familyID, currentJobID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE user_family_preferences SET current_student_id = NULL, onboarding_resume_student_id = NULL, updated_at = now() WHERE family_id = $1::uuid AND (current_student_id = $2::uuid OR onboarding_resume_student_id = $2::uuid)`, familyID, studentID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM notification_deliveries WHERE family_id = $1::uuid AND student_id = $2::uuid`, familyID, studentID); err != nil {
		return err
	}
	command, err := tx.Exec(ctx, `DELETE FROM students WHERE id = $1::uuid AND family_id = $2::uuid`, studentID, familyID)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return pgx.ErrNoRows
	}
	return nil
}

func deleteFamilyData(ctx context.Context, tx pgx.Tx, familyID, currentJobID string) (map[string]any, error) {
	if _, err := tx.Exec(ctx, `UPDATE data_jobs SET result_json = '{}'::jsonb, updated_at = now() WHERE family_id = $1::uuid AND id <> $2::uuid`, familyID, currentJobID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE users SET current_family_id = NULL, updated_at = now() WHERE current_family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM user_family_preferences WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM family_invitations WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM family_memberships WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM students WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM education_goals WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM decision_plans WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM consents WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM notification_preferences WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM notification_deliveries WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM saved_comparisons WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	// Follows recorded under this family, for every member. Follows a member
	// made in another family stay.
	if _, err := tx.Exec(ctx, `DELETE FROM school_follows WHERE family_id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE families SET status = 'deleted', display_name = 'Deleted family', updated_at = now() WHERE id = $1::uuid`, familyID); err != nil {
		return nil, err
	}
	return map[string]any{"deleted": "family", "familyId": familyID, "retained": []string{"data_job", "audit_events"}}, nil
}

func mustJSON(value any) []byte {
	encoded, err := json.Marshal(value)
	if err != nil {
		return []byte(`{}`)
	}
	return encoded
}
