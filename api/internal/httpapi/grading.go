package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
)

type GradingReviewDTO struct {
	ID             string         `json:"id"`
	StudentID      string         `json:"studentId"`
	AttemptID      string         `json:"attemptId"`
	GradingRunID   string         `json:"gradingRunId"`
	Status         string         `json:"status"`
	Reason         string         `json:"reason"`
	NodeKey        string         `json:"nodeKey,omitempty"`
	QuestionStem   string         `json:"questionStem"`
	Response       map[string]any `json:"response"`
	ProposedScore  *float64       `json:"proposedScore,omitempty"`
	ProposedResult map[string]any `json:"proposedResult,omitempty"`
	FinalScore     *float64       `json:"finalScore,omitempty"`
	FinalMaxScore  float64        `json:"finalMaxScore"`
	ReviewerNote   string         `json:"reviewerNote,omitempty"`
	CreatedAt      time.Time      `json:"createdAt"`
	UpdatedAt      time.Time      `json:"updatedAt"`
	ResolvedAt     *time.Time     `json:"resolvedAt,omitempty"`
}

type gradingReviewResolveRequest struct {
	Status string   `json:"status"`
	Score  *float64 `json:"score,omitempty"`
	Note   string   `json:"note,omitempty"`
}

type GradingAppealDTO struct {
	ID              string     `json:"id"`
	StudentID       string     `json:"studentId"`
	GradingReviewID string     `json:"gradingReviewId"`
	Status          string     `json:"status"`
	Reason          string     `json:"reason"`
	RequestedScore  *float64   `json:"requestedScore,omitempty"`
	FinalScore      *float64   `json:"finalScore,omitempty"`
	ReviewScore     *float64   `json:"reviewScore,omitempty"`
	ReviewMaxScore  float64    `json:"reviewMaxScore"`
	QuestionStem    string     `json:"questionStem"`
	ReviewerNote    string     `json:"reviewerNote,omitempty"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt"`
	ResolvedAt      *time.Time `json:"resolvedAt,omitempty"`
}

type gradingAppealRequest struct {
	Reason         string   `json:"reason"`
	RequestedScore *float64 `json:"requestedScore,omitempty"`
}

type gradingAppealResolveRequest struct {
	Status string   `json:"status"`
	Score  *float64 `json:"score,omitempty"`
	Note   string   `json:"note,omitempty"`
}

func (a *API) registerGradingRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/grading/reviews", a.listGradingReviews)
	r.With(authService.RequireSession).Post("/grading/reviews/{reviewId}/claim", a.claimGradingReview)
	r.With(authService.RequireSession).Post("/grading/reviews/{reviewId}/resolve", a.resolveGradingReview)
	r.With(authService.RequireSession).Get("/grading/appeals", a.listGradingAppeals)
	r.With(authService.RequireSession).Post("/grading/reviews/{reviewId}/appeal", a.createGradingAppeal)
	r.With(authService.RequireSession).Post("/grading/appeals/{appealId}/claim", a.claimGradingAppeal)
	r.With(authService.RequireSession).Post("/grading/appeals/{appealId}/resolve", a.resolveGradingAppeal)
}

func gradingScopedStudentIDs(scopeJSON []byte) []string {
	var scope struct {
		StudentIDs []string `json:"studentIds"`
	}
	if len(scopeJSON) == 0 || json.Unmarshal(scopeJSON, &scope) != nil {
		return nil
	}
	return scope.StudentIDs
}

func (a *API) gradingMember(ctx context.Context, userID string) (family.FamilyDTO, string, []string, error) {
	currentFamily, err := a.planningFamily(ctx, userID)
	if err != nil {
		return family.FamilyDTO{}, "", nil, err
	}
	var role string
	var scopeJSON []byte
	if err := a.db.QueryRow(ctx, `
		SELECT role, scope_json FROM family_memberships
		WHERE family_id = $1::uuid AND user_id = $2::uuid AND status = 'active'`, currentFamily.ID, userID).Scan(&role, &scopeJSON); err != nil {
		return family.FamilyDTO{}, "", nil, err
	}
	return currentFamily, role, gradingScopedStudentIDs(scopeJSON), nil
}

func (a *API) gradingReviewFamily(ctx context.Context, userID string) (family.FamilyDTO, error) {
	currentFamily, role, _, err := a.gradingMember(ctx, userID)
	if err != nil {
		return family.FamilyDTO{}, err
	}
	if role != "family_owner" && role != "guardian" {
		return family.FamilyDTO{}, errPlanningDenied
	}
	return currentFamily, nil
}

func (a *API) ensureGradingReviewAccess(ctx context.Context, userID, familyID, reviewID string) error {
	var studentID, role string
	var scopeJSON []byte
	err := a.db.QueryRow(ctx, `
		SELECT gr.student_id::text, fm.role, fm.scope_json
		FROM grading_reviews gr
		JOIN family_memberships fm ON fm.family_id = gr.family_id AND fm.user_id = $2::uuid AND fm.status = 'active'
		WHERE gr.id = $1::uuid AND gr.family_id = $3::uuid`, reviewID, userID, familyID).Scan(&studentID, &role, &scopeJSON)
	if errors.Is(err, pgx.ErrNoRows) {
		return errPlanningNotFound
	}
	if err != nil {
		return err
	}
	if !family.ScopeAllowsStudent(role, scopeJSON, studentID) {
		return errPlanningDenied
	}
	return nil
}

func (a *API) ensureGradingAppealAccess(ctx context.Context, userID, familyID, appealID string) error {
	var studentID, role string
	var scopeJSON []byte
	err := a.db.QueryRow(ctx, `
		SELECT ga.student_id::text, fm.role, fm.scope_json
		FROM grading_appeals ga
		JOIN family_memberships fm ON fm.family_id = ga.family_id AND fm.user_id = $2::uuid AND fm.status = 'active'
		WHERE ga.id = $1::uuid AND ga.family_id = $3::uuid`, appealID, userID, familyID).Scan(&studentID, &role, &scopeJSON)
	if errors.Is(err, pgx.ErrNoRows) {
		return errPlanningNotFound
	}
	if err != nil {
		return err
	}
	if !family.ScopeAllowsStudent(role, scopeJSON, studentID) {
		return errPlanningDenied
	}
	return nil
}

func gradingReviewError(w http.ResponseWriter, r *http.Request, status int, code, message string) {
	httpx.WriteError(w, r, status, code, message)
}

func readGradingReview(ctx context.Context, queryer learningQueryer, familyID, reviewID string) (GradingReviewDTO, error) {
	var review GradingReviewDTO
	var response, proposedResult []byte
	err := queryer.QueryRow(ctx, `
		SELECT gr.id::text, gr.student_id::text, gr.attempt_id::text, gr.grading_run_id::text, gr.status, gr.reason,
		       COALESCE(kn.node_key, ''), qv.stem, la.response_json, gr.proposed_score::float8, gr.proposed_result_json, gr.final_score::float8,
		       gr.final_max_score::float8, COALESCE(gr.reviewer_note, ''), gr.created_at, gr.updated_at, gr.resolved_at
		FROM grading_reviews gr
		JOIN learning_attempts la ON la.id = gr.attempt_id
		JOIN question_versions qv ON qv.id = la.question_version_id
		LEFT JOIN LATERAL (
			SELECT kn.node_key FROM question_version_nodes qvn JOIN knowledge_nodes kn ON kn.id = qvn.knowledge_node_id
			WHERE qvn.question_version_id = qv.id ORDER BY kn.node_key LIMIT 1
		) kn ON true
		WHERE gr.id = $1::uuid AND gr.family_id = $2::uuid`, reviewID, familyID).Scan(
		&review.ID, &review.StudentID, &review.AttemptID, &review.GradingRunID, &review.Status, &review.Reason,
		&review.NodeKey, &review.QuestionStem, &response, &review.ProposedScore, &proposedResult, &review.FinalScore, &review.FinalMaxScore,
		&review.ReviewerNote, &review.CreatedAt, &review.UpdatedAt, &review.ResolvedAt)
	if err != nil {
		return review, err
	}
	review.Response = map[string]any{}
	if len(response) > 0 {
		_ = json.Unmarshal(response, &review.Response)
	}
	review.ProposedResult = map[string]any{}
	if len(proposedResult) > 0 {
		_ = json.Unmarshal(proposedResult, &review.ProposedResult)
	}
	return review, nil
}

func (a *API) listGradingReviews(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		gradingReviewError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, role, scopedStudentIDs, err := a.gradingMember(r.Context(), principal.User.ID)
	if errors.Is(err, errPlanningDenied) || role != "family_owner" && role != "guardian" {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_REVIEW_DENIED", "Only a family owner or guardian can review answers")
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	if status == "" {
		status = "open"
	}
	if status != "all" && status != "open" && status != "approved" && status != "rejected" && status != "in_review" && status != "queued" {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_REVIEW_REQUEST_INVALID", "Review status is invalid")
		return
	}
	studentFilter := ""
	args := []any{currentFamily.ID, status}
	if role != "family_owner" {
		if len(scopedStudentIDs) == 0 {
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"reviews": []GradingReviewDTO{}}})
			return
		}
		studentFilter = " AND gr.student_id::text = ANY($3::text[])"
		args = append(args, scopedStudentIDs)
	}
	query := `
		SELECT gr.id::text, gr.student_id::text, gr.attempt_id::text, gr.grading_run_id::text, gr.status, gr.reason,
		       COALESCE(kn.node_key, ''), qv.stem, la.response_json, gr.proposed_score::float8, gr.proposed_result_json, gr.final_score::float8,
		       gr.final_max_score::float8, COALESCE(gr.reviewer_note, ''), gr.created_at, gr.updated_at, gr.resolved_at
		FROM grading_reviews gr
		JOIN learning_attempts la ON la.id = gr.attempt_id
		JOIN question_versions qv ON qv.id = la.question_version_id
		LEFT JOIN LATERAL (
			SELECT kn.node_key FROM question_version_nodes qvn JOIN knowledge_nodes kn ON kn.id = qvn.knowledge_node_id
			WHERE qvn.question_version_id = qv.id ORDER BY kn.node_key LIMIT 1
		) kn ON true
		WHERE gr.family_id = $1::uuid
		  AND ($2 = 'all' OR ($2 = 'open' AND gr.status IN ('queued', 'in_review')) OR gr.status = $2)` + studentFilter + `
		ORDER BY CASE gr.status WHEN 'in_review' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END, gr.created_at DESC LIMIT 50`
	rows, err := a.db.Query(r.Context(), query, args...)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	defer rows.Close()
	reviews := []GradingReviewDTO{}
	for rows.Next() {
		var review GradingReviewDTO
		var response, proposedResult []byte
		if err := rows.Scan(&review.ID, &review.StudentID, &review.AttemptID, &review.GradingRunID, &review.Status, &review.Reason,
			&review.NodeKey, &review.QuestionStem, &response, &review.ProposedScore, &proposedResult, &review.FinalScore, &review.FinalMaxScore,
			&review.ReviewerNote, &review.CreatedAt, &review.UpdatedAt, &review.ResolvedAt); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
			return
		}
		review.Response = map[string]any{}
		if len(response) > 0 {
			_ = json.Unmarshal(response, &review.Response)
		}
		review.ProposedResult = map[string]any{}
		if len(proposedResult) > 0 {
			_ = json.Unmarshal(proposedResult, &review.ProposedResult)
		}
		reviews = append(reviews, review)
	}
	if err := rows.Err(); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"reviews": reviews}})
}

func (a *API) claimGradingReview(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		gradingReviewError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, err := a.gradingReviewFamily(r.Context(), principal.User.ID)
	if errors.Is(err, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_REVIEW_DENIED", "Only a family owner or guardian can review answers")
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	reviewID := chi.URLParam(r, "reviewId")
	if accessErr := a.ensureGradingReviewAccess(r.Context(), principal.User.ID, currentFamily.ID, reviewID); errors.Is(accessErr, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_REVIEW_DENIED", "You do not have access to this student result")
		return
	} else if errors.Is(accessErr, errPlanningNotFound) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_REVIEW_NOT_FOUND", "Grading review was not found")
		return
	} else if accessErr != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "grading.reviews.claim:" + reviewID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash([]byte(`{"claim":true}`)))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var status string
	if err := tx.QueryRow(r.Context(), `SELECT status FROM grading_reviews WHERE id = $1::uuid AND family_id = $2::uuid FOR UPDATE`, reviewID, currentFamily.ID).Scan(&status); errors.Is(err, pgx.ErrNoRows) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_REVIEW_NOT_FOUND", "Grading review was not found")
		return
	} else if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	if status == "approved" || status == "rejected" {
		gradingReviewError(w, r, http.StatusConflict, "GRADING_REVIEW_RESOLVED", "This grading review is already resolved")
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE grading_reviews SET status = 'in_review', reviewer_user_id = $2::uuid, claimed_at = COALESCE(claimed_at, now()), updated_at = now() WHERE id = $1::uuid AND family_id = $3::uuid`, reviewID, principal.User.ID, currentFamily.ID); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'grading.review.claim', 'grading_review', $3, $4, 'succeeded', $5::jsonb)`, principal.User.ID, currentFamily.ID, reviewID, middleware.GetReqID(r.Context()), `{"status":"in_review"}`); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	review, err := readGradingReview(r.Context(), tx, currentFamily.ID, reviewID)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	response := map[string]any{"data": review}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func (a *API) resolveGradingReview(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		gradingReviewError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input gradingReviewResolveRequest
	if err := learningDecodeJSON(w, r, &input); err != nil || (input.Status != "approved" && input.Status != "rejected") {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_REVIEW_REQUEST_INVALID", "Review resolution is invalid")
		return
	}
	currentFamily, err := a.gradingReviewFamily(r.Context(), principal.User.ID)
	if errors.Is(err, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_REVIEW_DENIED", "Only a family owner or guardian can review answers")
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	reviewID := chi.URLParam(r, "reviewId")
	if accessErr := a.ensureGradingReviewAccess(r.Context(), principal.User.ID, currentFamily.ID, reviewID); errors.Is(accessErr, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_REVIEW_DENIED", "You do not have access to this student result")
		return
	} else if errors.Is(accessErr, errPlanningNotFound) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_REVIEW_NOT_FOUND", "Grading review was not found")
		return
	} else if accessErr != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	canonical, _ := json.Marshal(input)
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "grading.reviews.resolve:" + reviewID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonical))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var studentID, gradingRunID, curriculumID, nodeID, reviewStatus string
	var maxScore float64
	if err := tx.QueryRow(r.Context(), `
		SELECT gr.student_id::text, gr.grading_run_id::text, gr.final_max_score::float8, gr.status, me.curriculum_id::text, COALESCE(me.knowledge_node_id::text, '')
		FROM grading_reviews gr JOIN mastery_evidence me ON me.grading_run_id = gr.grading_run_id
		WHERE gr.id = $1::uuid AND gr.family_id = $2::uuid FOR UPDATE`, reviewID, currentFamily.ID).Scan(&studentID, &gradingRunID, &maxScore, &reviewStatus, &curriculumID, &nodeID); errors.Is(err, pgx.ErrNoRows) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_REVIEW_NOT_FOUND", "Grading review was not found")
		return
	} else if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	if reviewStatus == "approved" || reviewStatus == "rejected" {
		gradingReviewError(w, r, http.StatusConflict, "GRADING_REVIEW_RESOLVED", "This grading review is already resolved")
		return
	}
	if input.Status == "approved" && (input.Score == nil || *input.Score < 0 || *input.Score > maxScore) {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_REVIEW_SCORE_INVALID", "Approved score must be within the question score range")
		return
	}
	finalResult, _ := json.Marshal(map[string]any{"source": "human_review", "status": input.Status, "note": strings.TrimSpace(input.Note), "ruleVersion": "grading-review-2026.1"})
	if _, err := tx.Exec(r.Context(), `UPDATE grading_reviews SET status = $2, final_score = $3, final_result_json = $4::jsonb, reviewer_user_id = $5::uuid, reviewer_note = $6, resolved_at = now(), updated_at = now() WHERE id = $1::uuid AND family_id = $7::uuid`, reviewID, input.Status, input.Score, finalResult, principal.User.ID, strings.TrimSpace(input.Note), currentFamily.ID); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	if input.Status == "approved" {
		if _, err := tx.Exec(r.Context(), `UPDATE grading_runs SET status = 'succeeded', score = $2, confidence = 0.95, mastery_eligible = true, result_json = $3::jsonb WHERE id = $1::uuid`, gradingRunID, *input.Score, finalResult); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
			return
		}
		if _, err := tx.Exec(r.Context(), `UPDATE mastery_evidence SET status = 'confirmed', score = $2, confidence = 0.95 WHERE grading_run_id = $1::uuid`, gradingRunID, *input.Score); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
			return
		}
		if nodeID != "" {
			if err := refreshMasterySnapshot(r.Context(), tx, currentFamily.ID, studentID, curriculumID, nodeID); err != nil {
				gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
				return
			}
		}
	} else {
		if _, err := tx.Exec(r.Context(), `UPDATE grading_runs SET status = 'failed', confidence = 0, mastery_eligible = false, result_json = $2::jsonb WHERE id = $1::uuid`, gradingRunID, finalResult); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
			return
		}
		if _, err := tx.Exec(r.Context(), `UPDATE mastery_evidence SET status = 'rejected', confidence = 0 WHERE grading_run_id = $1::uuid`, gradingRunID); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
			return
		}
	}
	metadata, _ := json.Marshal(map[string]any{"status": input.Status, "gradingRunId": gradingRunID, "score": input.Score})
	if _, err := tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'grading.review.resolve', 'grading_review', $3, $4, 'succeeded', $5::jsonb)`, principal.User.ID, currentFamily.ID, reviewID, middleware.GetReqID(r.Context()), metadata); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	review, err := readGradingReview(r.Context(), tx, currentFamily.ID, reviewID)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	response := map[string]any{"data": review}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading reviews are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func readGradingAppeal(ctx context.Context, queryer learningQueryer, familyID, appealID string) (GradingAppealDTO, error) {
	var appeal GradingAppealDTO
	err := queryer.QueryRow(ctx, `
		SELECT ga.id::text, ga.student_id::text, ga.grading_review_id::text, ga.status, ga.reason,
		       ga.requested_score::float8, ga.final_score::float8, gr.final_score::float8, gr.final_max_score::float8,
		       qv.stem, COALESCE(ga.reviewer_note, ''), ga.created_at, ga.updated_at, ga.resolved_at
		FROM grading_appeals ga
		JOIN grading_reviews gr ON gr.id = ga.grading_review_id
		JOIN learning_attempts la ON la.id = gr.attempt_id
		JOIN question_versions qv ON qv.id = la.question_version_id
		WHERE ga.id = $1::uuid AND ga.family_id = $2::uuid`, appealID, familyID).Scan(
		&appeal.ID, &appeal.StudentID, &appeal.GradingReviewID, &appeal.Status, &appeal.Reason,
		&appeal.RequestedScore, &appeal.FinalScore, &appeal.ReviewScore, &appeal.ReviewMaxScore,
		&appeal.QuestionStem, &appeal.ReviewerNote, &appeal.CreatedAt, &appeal.UpdatedAt, &appeal.ResolvedAt)
	return appeal, err
}

func gradingAppealStatusClause(status string) bool {
	return status == "all" || status == "open" || status == "submitted" || status == "in_review" || status == "accepted" || status == "rejected"
}

func (a *API) listGradingAppeals(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		gradingReviewError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, role, scopedStudentIDs, err := a.gradingMember(r.Context(), principal.User.ID)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if role != "family_owner" && role != "guardian" && role != "student" {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_APPEAL_DENIED", "You do not have permission to view grading appeals")
		return
	}
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	if status == "" {
		status = "open"
	}
	if !gradingAppealStatusClause(status) {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_APPEAL_REQUEST_INVALID", "Appeal status is invalid")
		return
	}
	studentFilter := ""
	args := []any{currentFamily.ID, status}
	if role != "family_owner" {
		if len(scopedStudentIDs) == 0 {
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"appeals": []GradingAppealDTO{}}})
			return
		}
		studentFilter = " AND ga.student_id::text = ANY($3::text[])"
		args = append(args, scopedStudentIDs)
	}
	query := `
		SELECT ga.id::text, ga.student_id::text, ga.grading_review_id::text, ga.status, ga.reason,
		       ga.requested_score::float8, ga.final_score::float8, gr.final_score::float8, gr.final_max_score::float8,
		       qv.stem, COALESCE(ga.reviewer_note, ''), ga.created_at, ga.updated_at, ga.resolved_at
		FROM grading_appeals ga
		JOIN grading_reviews gr ON gr.id = ga.grading_review_id
		JOIN learning_attempts la ON la.id = gr.attempt_id
		JOIN question_versions qv ON qv.id = la.question_version_id
		WHERE ga.family_id = $1::uuid
		  AND ($2 = 'all' OR ($2 = 'open' AND ga.status IN ('submitted', 'in_review')) OR ga.status = $2)` + studentFilter + `
		ORDER BY CASE ga.status WHEN 'in_review' THEN 0 WHEN 'submitted' THEN 1 ELSE 2 END, ga.created_at DESC LIMIT 50`
	rows, err := a.db.Query(r.Context(), query, args...)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	defer rows.Close()
	appeals := []GradingAppealDTO{}
	for rows.Next() {
		var appeal GradingAppealDTO
		if err := rows.Scan(&appeal.ID, &appeal.StudentID, &appeal.GradingReviewID, &appeal.Status, &appeal.Reason,
			&appeal.RequestedScore, &appeal.FinalScore, &appeal.ReviewScore, &appeal.ReviewMaxScore,
			&appeal.QuestionStem, &appeal.ReviewerNote, &appeal.CreatedAt, &appeal.UpdatedAt, &appeal.ResolvedAt); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
			return
		}
		appeals = append(appeals, appeal)
	}
	if err := rows.Err(); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"appeals": appeals}})
}

func (a *API) createGradingAppeal(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		gradingReviewError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input gradingAppealRequest
	if err := learningDecodeJSON(w, r, &input); err != nil || strings.TrimSpace(input.Reason) == "" || len([]rune(input.Reason)) > 2000 {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_APPEAL_REQUEST_INVALID", "Appeal reason must be between 1 and 2000 characters")
		return
	}
	currentFamily, role, scopedStudentIDs, err := a.gradingMember(r.Context(), principal.User.ID)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if role != "family_owner" && role != "guardian" && role != "student" {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_APPEAL_DENIED", "You do not have permission to submit a grading appeal")
		return
	}
	reviewID := chi.URLParam(r, "reviewId")
	key := r.Header.Get("Idempotency-Key")
	canonical, _ := json.Marshal(input)
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "grading.reviews.appeal:" + reviewID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonical))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var studentID, reviewStatus string
	var maxScore float64
	if err := tx.QueryRow(r.Context(), `SELECT student_id::text, status, final_max_score::float8 FROM grading_reviews WHERE id = $1::uuid AND family_id = $2::uuid`, reviewID, currentFamily.ID).Scan(&studentID, &reviewStatus, &maxScore); errors.Is(err, pgx.ErrNoRows) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_REVIEW_NOT_FOUND", "Grading review was not found")
		return
	} else if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if reviewStatus != "approved" && reviewStatus != "rejected" {
		gradingReviewError(w, r, http.StatusConflict, "GRADING_APPEAL_NOT_READY", "Only a resolved grading review can be appealed")
		return
	}
	if role != "family_owner" && !containsString(scopedStudentIDs, studentID) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_APPEAL_DENIED", "You can only appeal a permitted student result")
		return
	}
	if input.RequestedScore != nil && (*input.RequestedScore < 0 || *input.RequestedScore > maxScore) {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_APPEAL_SCORE_INVALID", "Requested score must be within the question score range")
		return
	}
	var appealID string
	if err := tx.QueryRow(r.Context(), `
		INSERT INTO grading_appeals(family_id, student_id, grading_review_id, status, reason, requested_score)
		VALUES ($1::uuid, $2::uuid, $3::uuid, 'submitted', $4, $5)
		ON CONFLICT (grading_review_id) DO NOTHING
		RETURNING id::text`, currentFamily.ID, studentID, reviewID, strings.TrimSpace(input.Reason), input.RequestedScore).Scan(&appealID); errors.Is(err, pgx.ErrNoRows) {
		gradingReviewError(w, r, http.StatusConflict, "GRADING_APPEAL_EXISTS", "This grading review already has an appeal")
		return
	} else if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'grading.appeal.submit', 'grading_appeal', $3, $4, 'succeeded', $5::jsonb)`, principal.User.ID, currentFamily.ID, appealID, middleware.GetReqID(r.Context()), `{"reviewId":"`+reviewID+`"}`); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	appeal, err := readGradingAppeal(r.Context(), tx, currentFamily.ID, appealID)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	response := map[string]any{"data": appeal}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusCreated, response); err != nil || tx.Commit(r.Context()) != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, response)
}

func containsString(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func (a *API) claimGradingAppeal(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		gradingReviewError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, err := a.gradingReviewFamily(r.Context(), principal.User.ID)
	if errors.Is(err, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_APPEAL_DENIED", "Only a family owner or guardian can review appeals")
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	appealID := chi.URLParam(r, "appealId")
	if accessErr := a.ensureGradingAppealAccess(r.Context(), principal.User.ID, currentFamily.ID, appealID); errors.Is(accessErr, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_APPEAL_DENIED", "You do not have access to this student result")
		return
	} else if errors.Is(accessErr, errPlanningNotFound) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_APPEAL_NOT_FOUND", "Grading appeal was not found")
		return
	} else if accessErr != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "grading.appeals.claim:" + appealID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash([]byte(`{"claim":true}`)))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var status string
	if err := tx.QueryRow(r.Context(), `SELECT status FROM grading_appeals WHERE id = $1::uuid AND family_id = $2::uuid FOR UPDATE`, appealID, currentFamily.ID).Scan(&status); errors.Is(err, pgx.ErrNoRows) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_APPEAL_NOT_FOUND", "Grading appeal was not found")
		return
	} else if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if status == "accepted" || status == "rejected" {
		gradingReviewError(w, r, http.StatusConflict, "GRADING_APPEAL_RESOLVED", "This grading appeal is already resolved")
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE grading_appeals SET status = 'in_review', reviewer_user_id = $2::uuid, claimed_at = COALESCE(claimed_at, now()), updated_at = now() WHERE id = $1::uuid AND family_id = $3::uuid`, appealID, principal.User.ID, currentFamily.ID); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'grading.appeal.claim', 'grading_appeal', $3, $4, 'succeeded', $5::jsonb)`, principal.User.ID, currentFamily.ID, appealID, middleware.GetReqID(r.Context()), `{"status":"in_review"}`); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	appeal, err := readGradingAppeal(r.Context(), tx, currentFamily.ID, appealID)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	response := map[string]any{"data": appeal}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func (a *API) resolveGradingAppeal(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		gradingReviewError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input gradingAppealResolveRequest
	if err := learningDecodeJSON(w, r, &input); err != nil || (input.Status != "accepted" && input.Status != "rejected") {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_APPEAL_REQUEST_INVALID", "Appeal resolution is invalid")
		return
	}
	currentFamily, err := a.gradingReviewFamily(r.Context(), principal.User.ID)
	if errors.Is(err, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_APPEAL_DENIED", "Only a family owner or guardian can resolve appeals")
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	appealID := chi.URLParam(r, "appealId")
	if accessErr := a.ensureGradingAppealAccess(r.Context(), principal.User.ID, currentFamily.ID, appealID); errors.Is(accessErr, errPlanningDenied) {
		gradingReviewError(w, r, http.StatusForbidden, "GRADING_APPEAL_DENIED", "You do not have access to this student result")
		return
	} else if errors.Is(accessErr, errPlanningNotFound) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_APPEAL_NOT_FOUND", "Grading appeal was not found")
		return
	} else if accessErr != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	canonical, _ := json.Marshal(input)
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "grading.appeals.resolve:" + appealID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonical))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var reviewID, studentID, gradingRunID, curriculumID, nodeID, appealStatus string
	var maxScore float64
	if err := tx.QueryRow(r.Context(), `
		SELECT ga.grading_review_id::text, ga.student_id::text, gr.grading_run_id::text, ga.status,
		       gr.final_max_score::float8, COALESCE(me.curriculum_id::text, ''), COALESCE(me.knowledge_node_id::text, '')
		FROM grading_appeals ga
		JOIN grading_reviews gr ON gr.id = ga.grading_review_id
		LEFT JOIN mastery_evidence me ON me.grading_run_id = gr.grading_run_id
		WHERE ga.id = $1::uuid AND ga.family_id = $2::uuid FOR UPDATE OF ga, gr`, appealID, currentFamily.ID).Scan(&reviewID, &studentID, &gradingRunID, &appealStatus, &maxScore, &curriculumID, &nodeID); errors.Is(err, pgx.ErrNoRows) {
		gradingReviewError(w, r, http.StatusNotFound, "GRADING_APPEAL_NOT_FOUND", "Grading appeal was not found")
		return
	} else if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if appealStatus == "accepted" || appealStatus == "rejected" {
		gradingReviewError(w, r, http.StatusConflict, "GRADING_APPEAL_RESOLVED", "This grading appeal is already resolved")
		return
	}
	if input.Status == "accepted" && (input.Score == nil || *input.Score < 0 || *input.Score > maxScore) {
		gradingReviewError(w, r, http.StatusBadRequest, "GRADING_APPEAL_SCORE_INVALID", "Accepted score must be within the question score range")
		return
	}
	finalResult, _ := json.Marshal(map[string]any{"source": "appeal", "status": input.Status, "note": strings.TrimSpace(input.Note), "ruleVersion": "grading-appeal-2026.1"})
	if _, err := tx.Exec(r.Context(), `UPDATE grading_appeals SET status = $2, final_score = $3, reviewer_user_id = $4::uuid, reviewer_note = $5, resolved_at = now(), updated_at = now() WHERE id = $1::uuid AND family_id = $6::uuid`, appealID, input.Status, input.Score, principal.User.ID, strings.TrimSpace(input.Note), currentFamily.ID); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	if input.Status == "accepted" {
		if _, err := tx.Exec(r.Context(), `UPDATE grading_reviews SET status = 'approved', final_score = $2, final_result_json = $3::jsonb, reviewer_user_id = $4::uuid, reviewer_note = $5, resolved_at = COALESCE(resolved_at, now()), updated_at = now() WHERE id = $1::uuid AND family_id = $6::uuid`, reviewID, *input.Score, finalResult, principal.User.ID, strings.TrimSpace(input.Note), currentFamily.ID); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
			return
		}
		if _, err := tx.Exec(r.Context(), `UPDATE grading_runs SET status = 'succeeded', score = $2, confidence = 0.95, mastery_eligible = true, result_json = $3::jsonb WHERE id = $1::uuid`, gradingRunID, *input.Score, finalResult); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
			return
		}
		if _, err := tx.Exec(r.Context(), `UPDATE mastery_evidence SET status = 'confirmed', score = $2, confidence = 0.95 WHERE grading_run_id = $1::uuid`, gradingRunID, *input.Score); err != nil {
			gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
			return
		}
		if nodeID != "" {
			if err := refreshMasterySnapshot(r.Context(), tx, currentFamily.ID, studentID, curriculumID, nodeID); err != nil {
				gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
				return
			}
		}
	}
	metadata, _ := json.Marshal(map[string]any{"status": input.Status, "reviewId": reviewID, "score": input.Score})
	if _, err := tx.Exec(r.Context(), `INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json) VALUES ($1::uuid, $2::uuid, 'grading.appeal.resolve', 'grading_appeal', $3, $4, 'succeeded', $5::jsonb)`, principal.User.ID, currentFamily.ID, appealID, middleware.GetReqID(r.Context()), metadata); err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	appeal, err := readGradingAppeal(r.Context(), tx, currentFamily.ID, appealID)
	if err != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	response := map[string]any{"data": appeal}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		gradingReviewError(w, r, http.StatusServiceUnavailable, "GRADING_SERVICE_UNAVAILABLE", "Grading appeals are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}
