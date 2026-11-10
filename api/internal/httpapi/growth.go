package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	familydomain "github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

const growthRuleVersion = "growth-2026.1"

var errGrowthGoalRequired = errors.New("growth goal is required")

type GapDTO struct {
	ID              string         `json:"id"`
	GoalID          string         `json:"goalId"`
	RequirementID   *string        `json:"requirementId,omitempty"`
	GapKey          string         `json:"gapKey"`
	Status          string         `json:"status"`
	Target          map[string]any `json:"target"`
	Current         map[string]any `json:"current"`
	GapValue        *float64       `json:"gapValue,omitempty"`
	EvidenceCount   int            `json:"evidenceCount"`
	Confidence      string         `json:"confidence"`
	Deadline        *string        `json:"deadline,omitempty"`
	Controllability string         `json:"controllability"`
	Impact          string         `json:"impact"`
	Urgency         string         `json:"urgency"`
	RuleVersion     string         `json:"ruleVersion"`
	UpdatedAt       time.Time      `json:"updatedAt"`
}

type BottleneckDTO struct {
	ID              string    `json:"id"`
	GoalID          string    `json:"goalId"`
	GapID           string    `json:"gapId"`
	Category        string    `json:"category"`
	State           string    `json:"state"`
	Rank            string    `json:"rank"`
	Impact          string    `json:"impact"`
	Urgency         string    `json:"urgency"`
	Controllability string    `json:"controllability"`
	EvidenceWeight  float64   `json:"evidenceWeight"`
	PriorityReason  string    `json:"priorityReason"`
	Hypothesis      string    `json:"hypothesis"`
	Evidence        []any     `json:"evidence"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

type InterventionDTO struct {
	ID              string    `json:"id"`
	BottleneckID    string    `json:"bottleneckId"`
	Status          string    `json:"status"`
	Title           string    `json:"title"`
	Hypothesis      string    `json:"hypothesis"`
	Objective       string    `json:"objective"`
	SuccessCriteria string    `json:"successCriteria"`
	Reassessment    string    `json:"reassessment"`
	Fallback        string    `json:"fallback"`
	LoadMinutes     int       `json:"loadMinutes"`
	Owner           string    `json:"owner"`
	StartDate       *string   `json:"startDate,omitempty"`
	DueDate         *string   `json:"dueDate,omitempty"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

type TaskDTO struct {
	ID               string         `json:"id"`
	GoalID           string         `json:"goalId"`
	BottleneckID     string         `json:"bottleneckId"`
	InterventionID   string         `json:"interventionId"`
	Position         int            `json:"position"`
	TaskType         string         `json:"taskType"`
	Title            string         `json:"title"`
	Description      string         `json:"description"`
	Status           string         `json:"status"`
	EstimatedMinutes int            `json:"estimatedMinutes"`
	DueDate          *string        `json:"dueDate,omitempty"`
	Owner            string         `json:"owner"`
	SuccessCriteria  string         `json:"successCriteria"`
	Metadata         map[string]any `json:"metadata"`
	CompletedAt      *time.Time     `json:"completedAt,omitempty"`
	UpdatedAt        time.Time      `json:"updatedAt"`
}

type GrowthDTO struct {
	Status           string           `json:"status"`
	Gaps             []GapDTO         `json:"gaps"`
	Bottlenecks      []BottleneckDTO  `json:"bottlenecks"`
	ActiveBottleneck *BottleneckDTO   `json:"activeBottleneck,omitempty"`
	Intervention     *InterventionDTO `json:"intervention,omitempty"`
	Tasks            []TaskDTO        `json:"tasks"`
}

type growthTaskPatchRequest struct {
	ExpectedUpdatedAt string `json:"expectedUpdatedAt"`
	Status            string `json:"status"`
}

func (a *API) registerGrowthRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/students/{studentId}/growth", a.getGrowth)
	r.With(authService.RequireSession).Post("/students/{studentId}/growth/recompute", a.recomputeGrowth)
	r.With(authService.RequireSession).Patch("/tasks/{taskId}", a.patchTask)
}

func growthDecodeJSON(w http.ResponseWriter, r *http.Request, destination any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return errors.New("request body must contain one JSON value")
	}
	return nil
}

func growthIdempotencyError(w http.ResponseWriter, r *http.Request, err error) bool {
	switch {
	case errors.Is(err, idempotency.ErrKeyInvalid):
		httpx.WriteError(w, r, http.StatusBadRequest, "IDEMPOTENCY_KEY_INVALID", "A valid Idempotency-Key header is required")
		return true
	case errors.Is(err, idempotency.ErrKeyReused):
		httpx.WriteError(w, r, http.StatusConflict, "IDEMPOTENCY_KEY_REUSED", "The Idempotency-Key was already used for a different request")
		return true
	default:
		return false
	}
}

func growthReplay(w http.ResponseWriter, r *http.Request, tx pgx.Tx, replay *idempotency.Replay) bool {
	if replay == nil {
		return false
	}
	var payload any
	if json.Unmarshal(replay.Body, &payload) != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return true
	}
	httpx.WriteJSON(w, replay.Status, payload)
	return true
}

func (a *API) getGrowth(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	family, err := a.planningMembership(r.Context(), principal.User.ID, studentID, false)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	growth, err := readGrowth(r.Context(), a.db, family.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": growth})
}

func (a *API) recomputeGrowth(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	family, err := a.planningMembership(r.Context(), principal.User.ID, studentID, true)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if errors.Is(err, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "GROWTH_WRITE_DENIED", "You do not have permission to change this growth plan")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "growth.recompute:" + studentID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash([]byte(`{"recompute":true}`)))
	if growthIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	if growthReplay(w, r, tx, replay) {
		return
	}
	goalID, err := activeGoalID(r.Context(), tx, family.ID, studentID)
	if errors.Is(err, errGrowthGoalRequired) {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "GROWTH_GOAL_REQUIRED", "Create an education goal before generating growth actions")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	if err := ensureGrowthPlan(r.Context(), tx, family.ID, studentID, goalID); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	growth, err := readGrowth(r.Context(), tx, family.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	if err := insertDecisionEvent(r.Context(), tx, family.ID, studentID, goalID, "growth_recomputed", principal.User.ID, map[string]any{"ruleVersion": growthRuleVersion}); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	response := map[string]any{"data": growth}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func activeGoalID(ctx context.Context, queryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, familyID, studentID string) (string, error) {
	var goalID string
	err := queryer.QueryRow(ctx, `
		SELECT id::text FROM education_goals
		WHERE family_id = $1::uuid AND student_id = $2::uuid AND state <> 'archived'
		ORDER BY CASE WHEN state IN ('active', 'at_risk') THEN 0 WHEN state = 'candidate' THEN 1 ELSE 2 END,
		         CASE priority WHEN 'primary' THEN 0 WHEN 'alternative' THEN 1 ELSE 2 END,
		         updated_at DESC LIMIT 1`, familyID, studentID).Scan(&goalID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errGrowthGoalRequired
	}
	return goalID, err
}

type diagnosticEvidenceSummary struct {
	Count         int
	Score         float64
	MaxScore      float64
	WeakNodeKey   string
	WeakNodeTitle string
	WeakScore     float64
	WeakMax       float64
	WeakCount     int
}

func readDiagnosticEvidence(ctx context.Context, queryer growthQueryer, familyID, studentID string) (diagnosticEvidenceSummary, error) {
	var summary diagnosticEvidenceSummary
	if err := queryer.QueryRow(ctx, `
		SELECT count(*)::int, COALESCE(sum(me.score), 0)::float8, COALESCE(sum(me.max_score), 0)::float8
		FROM mastery_evidence me
		JOIN grading_runs gr ON gr.id = me.grading_run_id
		WHERE me.family_id = $1::uuid AND me.student_id = $2::uuid
		  AND me.evidence_type = 'diagnostic' AND me.status = 'confirmed' AND gr.mastery_eligible = true`, familyID, studentID).Scan(&summary.Count, &summary.Score, &summary.MaxScore); err != nil {
		return summary, err
	}
	rows, err := queryer.Query(ctx, `
		SELECT kn.node_key, kn.title, COALESCE(sum(me.score), 0)::float8, COALESCE(sum(me.max_score), 0)::float8, count(*)::int
		FROM mastery_evidence me
		JOIN grading_runs gr ON gr.id = me.grading_run_id AND gr.mastery_eligible = true
		JOIN knowledge_nodes kn ON kn.id = me.knowledge_node_id
		WHERE me.family_id = $1::uuid AND me.student_id = $2::uuid
		  AND me.evidence_type = 'diagnostic' AND me.status = 'confirmed'
		GROUP BY kn.node_key, kn.title
		ORDER BY CASE WHEN COALESCE(sum(me.max_score), 0) = 0 THEN 1 ELSE COALESCE(sum(me.score), 0) / sum(me.max_score) END ASC, count(*) DESC
		LIMIT 1`, familyID, studentID)
	if err != nil {
		return summary, err
	}
	defer rows.Close()
	if rows.Next() {
		if err := rows.Scan(&summary.WeakNodeKey, &summary.WeakNodeTitle, &summary.WeakScore, &summary.WeakMax, &summary.WeakCount); err != nil {
			return summary, err
		}
	}
	return summary, rows.Err()
}

func ensureGrowthPlan(ctx context.Context, tx pgx.Tx, familyID, studentID, goalID string) error {
	diagnostic, err := readDiagnosticEvidence(ctx, tx, familyID, studentID)
	if err != nil {
		return err
	}
	var estimatedStatus string
	var estimatedScore *int
	if err := tx.QueryRow(ctx, `
		SELECT value_status, CASE WHEN value_status = 'known' THEN (value_json #>> '{}')::int ELSE NULL END
		FROM student_profile_fields
		WHERE student_id = $1::uuid AND field_key = 'estimated_psle_score'
		ORDER BY field_version DESC LIMIT 1`, studentID).Scan(&estimatedStatus, &estimatedScore); errors.Is(err, pgx.ErrNoRows) {
		estimatedStatus = "unknown"
	} else if err != nil {
		return err
	}
	var requirementID *string
	_ = tx.QueryRow(ctx, `SELECT id::text FROM goal_requirements WHERE goal_id = $1::uuid AND requirement_key = 'psle_score_evidence'`, goalID).Scan(&requirementID)
	status := "unknown"
	confidence := "low"
	evidenceCount := 0
	if estimatedStatus == "known" && estimatedScore != nil {
		evidenceCount = 1
	}
	targetJSON, _ := json.Marshal(map[string]any{"requires": "subject_level_evidence", "stage": "p6"})
	currentEvidence := map[string]any{"estimatedPsleScoreStatus": estimatedStatus, "estimatedPsleScore": estimatedScore}
	if diagnostic.Count > 0 {
		evidenceCount = diagnostic.Count
		currentEvidence["diagnosticScore"] = diagnostic.Score
		currentEvidence["diagnosticMaxScore"] = diagnostic.MaxScore
		if diagnostic.Count >= 3 {
			status = "met"
			confidence = "high"
		} else {
			confidence = "medium"
		}
	}
	currentJSON, _ := json.Marshal(currentEvidence)
	var gapID string
	err = tx.QueryRow(ctx, `
		INSERT INTO gaps(family_id, student_id, goal_id, requirement_id, gap_key, status, target_json, current_json, evidence_count, confidence, controllability, impact, urgency, rule_version)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'subject_level_diagnostic', $5, $6::jsonb, $7::jsonb, $8, $9, 'high', 'high', 'medium', $10)
		ON CONFLICT (goal_id, gap_key) DO UPDATE SET
			requirement_id = EXCLUDED.requirement_id, status = EXCLUDED.status, target_json = EXCLUDED.target_json,
			current_json = EXCLUDED.current_json, evidence_count = EXCLUDED.evidence_count, confidence = EXCLUDED.confidence,
			controllability = EXCLUDED.controllability, impact = EXCLUDED.impact, urgency = EXCLUDED.urgency,
			rule_version = EXCLUDED.rule_version, updated_at = now()
		RETURNING id::text`, familyID, studentID, goalID, requirementID, status, targetJSON, currentJSON, evidenceCount, confidence, growthRuleVersion).Scan(&gapID)
	if err != nil {
		return err
	}
	if diagnostic.Count >= 3 && diagnostic.MaxScore > 0 {
		if diagnostic.Score/diagnostic.MaxScore >= 0.8 {
			return resolveDiagnosticUncertainty(ctx, tx, studentID, goalID, gapID)
		}
		return ensureAcademicBottleneck(ctx, tx, familyID, studentID, goalID, diagnostic)
	}
	// A student can keep historical goals, but only the current goal may own the
	// active primary bottleneck. Demote a previous goal before the partial unique
	// index is evaluated for the new one.
	if _, err := tx.Exec(ctx, `
		UPDATE bottlenecks SET state = 'observing', rank = 'secondary', updated_at = now()
		WHERE student_id = $1::uuid AND state = 'active' AND rank = 'primary' AND gap_id <> $2::uuid`, studentID, gapID); err != nil {
		return err
	}
	var bottleneckID string
	err = tx.QueryRow(ctx, `
		SELECT id::text FROM bottlenecks WHERE gap_id = $1::uuid AND state IN ('active', 'observing') ORDER BY rank, updated_at DESC LIMIT 1
		FOR UPDATE`, gapID).Scan(&bottleneckID)
	priorityReason := "Subject-level evidence is missing, so the system recommends diagnosis instead of naming a weak subject."
	hypothesis := "The current profile has an aggregate PSLE estimate but no subject-level diagnostic evidence."
	evidenceJSON, _ := json.Marshal([]any{map[string]any{"type": "profile", "field": "estimated_psle_score", "status": estimatedStatus}})
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO bottlenecks(family_id, student_id, goal_id, gap_id, category, state, rank, impact, urgency, controllability, evidence_weight, priority_reason, hypothesis, evidence_json)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'decision_uncertainty', 'active', 'primary', 'high', 'medium', 'high', 0.35, $5, $6, $7::jsonb)
			RETURNING id::text`, familyID, studentID, goalID, gapID, priorityReason, hypothesis, evidenceJSON).Scan(&bottleneckID)
	} else if err == nil {
		_, err = tx.Exec(ctx, `
			UPDATE bottlenecks SET state = 'active', rank = 'primary', impact = 'high', urgency = 'medium', controllability = 'high',
				evidence_weight = 0.35, priority_reason = $2, hypothesis = $3, evidence_json = $4::jsonb, updated_at = now()
			WHERE id = $1::uuid`, bottleneckID, priorityReason, hypothesis, evidenceJSON)
	}
	if err != nil {
		return err
	}
	var interventionID string
	err = tx.QueryRow(ctx, `SELECT id::text FROM interventions WHERE bottleneck_id = $1::uuid AND status IN ('draft', 'active') ORDER BY updated_at DESC LIMIT 1 FOR UPDATE`, bottleneckID).Scan(&interventionID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO interventions(family_id, student_id, goal_id, bottleneck_id, status, title, hypothesis, objective, success_criteria, reassessment, fallback, load_minutes, owner, start_date, due_date)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'active', 'growth.subject_diagnostic', $5, 'Collect subject-level evidence before choosing a content bottleneck.', 'Complete the diagnostic tasks and record the result without treating one attempt as a final judgment.', 'Review the diagnostic evidence after the task set is complete.', 'If evidence remains unclear, keep the bottleneck as unknown and ask a trusted adult or educator for review.', 50, 'student', CURRENT_DATE, CURRENT_DATE + 7)
			RETURNING id::text`, familyID, studentID, goalID, bottleneckID, hypothesis).Scan(&interventionID)
	} else if err != nil {
		return err
	}
	var taskCount int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM tasks WHERE intervention_id = $1::uuid AND status <> 'skipped'`, interventionID).Scan(&taskCount); err != nil {
		return err
	}
	if taskCount == 0 {
		tasks := []struct {
			kind, title, description, success string
			minutes                           int
		}{
			{"diagnostic", "growth.diagnostic.profile", "Review the current profile and confirm the information that is known or unknown.", "The student or family confirms the current evidence state.", 10},
			{"diagnostic", "growth.diagnostic.math", "Complete a short Math diagnostic to identify whether a subject-level gap is present.", "A diagnostic result is recorded, or the task is marked unclear for review.", 20},
			{"diagnostic", "growth.diagnostic.english", "Complete a short English reading diagnostic to identify whether language access is limiting the pathway.", "A diagnostic result is recorded, or the task is marked unclear for review.", 20},
		}
		for position, task := range tasks {
			metadata, _ := json.Marshal(map[string]any{"code": task.title, "generatedBy": growthRuleVersion})
			if _, err := tx.Exec(ctx, `
				INSERT INTO tasks(family_id, student_id, goal_id, bottleneck_id, intervention_id, position, task_type, title, description, estimated_minutes, due_date, owner, success_criteria, metadata_json)
				VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8, $9, $10, CURRENT_DATE + 7, 'student', $11, $12::jsonb)`, familyID, studentID, goalID, bottleneckID, interventionID, position+1, task.kind, task.title, task.description, task.minutes, task.success, metadata); err != nil {
				return err
			}
		}
	}
	return nil
}

func resolveDiagnosticUncertainty(ctx context.Context, tx pgx.Tx, studentID, goalID, evidenceGapID string) error {
	_, err := tx.Exec(ctx, `
		UPDATE bottlenecks SET state = 'resolved', resolved_at = COALESCE(resolved_at, now()), updated_at = now()
		WHERE student_id = $1::uuid AND goal_id = $2::uuid AND state = 'active' AND rank = 'primary'
		  AND category IN ('decision_uncertainty', 'academic_knowledge', 'academic_execution')`, studentID, goalID)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE interventions SET status = 'completed', updated_at = now()
		WHERE student_id = $1::uuid AND goal_id = $2::uuid AND status IN ('draft', 'active')`, studentID, goalID)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE tasks SET status = 'skipped', updated_at = now()
		WHERE student_id = $1::uuid AND goal_id = $2::uuid AND status IN ('todo', 'in_progress')
		  AND intervention_id IN (SELECT id FROM interventions WHERE student_id = $1::uuid AND goal_id = $2::uuid AND status = 'completed')`, studentID, goalID)
	return err
}

func ensureAcademicBottleneck(ctx context.Context, tx pgx.Tx, familyID, studentID, goalID string, diagnostic diagnosticEvidenceSummary) error {
	if diagnostic.WeakNodeKey == "" || diagnostic.WeakMax <= 0 {
		return nil
	}
	ratio := diagnostic.WeakScore / diagnostic.WeakMax
	category := "academic_execution"
	if ratio < 0.5 {
		category = "academic_knowledge"
	}
	gapStatus := "partially_met"
	if ratio < 0.5 {
		gapStatus = "not_met"
	}
	gapTarget, _ := json.Marshal(map[string]any{"mastery": 0.8, "nodeKey": diagnostic.WeakNodeKey})
	gapCurrent, _ := json.Marshal(map[string]any{"score": diagnostic.WeakScore, "maxScore": diagnostic.WeakMax, "ratio": ratio, "nodeKey": diagnostic.WeakNodeKey})
	var gapID string
	if err := tx.QueryRow(ctx, `
		INSERT INTO gaps(family_id, student_id, goal_id, gap_key, status, target_json, current_json, gap_value, evidence_count, confidence, controllability, impact, urgency, rule_version)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::jsonb, $7::jsonb, $8, $9, 'high', 'high', 'high', 'medium', $10)
		ON CONFLICT (goal_id, gap_key) DO UPDATE SET status = EXCLUDED.status, target_json = EXCLUDED.target_json,
			current_json = EXCLUDED.current_json, gap_value = EXCLUDED.gap_value, evidence_count = EXCLUDED.evidence_count,
			confidence = EXCLUDED.confidence, rule_version = EXCLUDED.rule_version, updated_at = now()
		RETURNING id::text`, familyID, studentID, goalID, "math:"+diagnostic.WeakNodeKey, gapStatus, gapTarget, gapCurrent, 1-ratio, diagnostic.WeakCount, growthRuleVersion).Scan(&gapID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE bottlenecks SET state = 'observing', rank = 'secondary', updated_at = now()
		WHERE student_id = $1::uuid AND state = 'active' AND rank = 'primary' AND gap_id <> $2::uuid`, studentID, gapID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE interventions SET status = 'completed', updated_at = now()
		WHERE student_id = $1::uuid AND goal_id = $2::uuid AND status IN ('draft', 'active')
		  AND bottleneck_id IN (SELECT id FROM bottlenecks WHERE student_id = $1::uuid AND state = 'observing' AND rank = 'secondary')`, studentID, goalID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE tasks SET status = 'skipped', updated_at = now()
		WHERE student_id = $1::uuid AND goal_id = $2::uuid AND status IN ('todo', 'in_progress')
		  AND intervention_id IN (SELECT id FROM interventions WHERE student_id = $1::uuid AND goal_id = $2::uuid AND status = 'completed')`, studentID, goalID); err != nil {
		return err
	}
	priorityReason := "The diagnostic found a low and repeatable result in " + diagnostic.WeakNodeTitle + "; the next action is targeted practice, not a broader plan change."
	hypothesis := "The student needs focused practice on " + diagnostic.WeakNodeTitle + " before the pathway can be reassessed."
	evidenceJSON, _ := json.Marshal([]any{map[string]any{"type": "diagnostic", "nodeKey": diagnostic.WeakNodeKey, "score": diagnostic.WeakScore, "maxScore": diagnostic.WeakMax, "evidenceCount": diagnostic.WeakCount}})
	var bottleneckID string
	err := tx.QueryRow(ctx, `SELECT id::text FROM bottlenecks WHERE gap_id = $1::uuid AND state IN ('active', 'observing') ORDER BY rank, updated_at DESC LIMIT 1 FOR UPDATE`, gapID).Scan(&bottleneckID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO bottlenecks(family_id, student_id, goal_id, gap_id, category, state, rank, impact, urgency, controllability, evidence_weight, priority_reason, hypothesis, evidence_json)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, 'active', 'primary', 'high', 'medium', 'high', 0.9, $6, $7, $8::jsonb)
			RETURNING id::text`, familyID, studentID, goalID, gapID, category, priorityReason, hypothesis, evidenceJSON).Scan(&bottleneckID)
	} else if err == nil {
		_, err = tx.Exec(ctx, `
			UPDATE bottlenecks SET category = $2, state = 'active', rank = 'primary', impact = 'high', urgency = 'medium', controllability = 'high',
				evidence_weight = 0.9, priority_reason = $3, hypothesis = $4, evidence_json = $5::jsonb, updated_at = now()
			WHERE id = $1::uuid`, bottleneckID, category, priorityReason, hypothesis, evidenceJSON)
	}
	if err != nil {
		return err
	}
	var interventionID string
	err = tx.QueryRow(ctx, `SELECT id::text FROM interventions WHERE bottleneck_id = $1::uuid AND status IN ('draft', 'active') ORDER BY updated_at DESC LIMIT 1 FOR UPDATE`, bottleneckID).Scan(&interventionID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO interventions(family_id, student_id, goal_id, bottleneck_id, status, title, hypothesis, objective, success_criteria, reassessment, fallback, load_minutes, owner, start_date, due_date)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'active', 'growth.math_practice', $5, $6, $7, $8, $9, 60, 'student', CURRENT_DATE, CURRENT_DATE + 7)
			RETURNING id::text`, familyID, studentID, goalID, bottleneckID, hypothesis,
			"Complete focused practice on "+diagnostic.WeakNodeTitle+" and repeat a short check.",
			"Two practice sets are complete and the follow-up check reaches at least 80%.",
			"Repeat an unseen check after the 7-day practice window.",
			"If the result remains unclear, keep the evidence bounded and ask an educator to review the working.").Scan(&interventionID)
	} else if err != nil {
		return err
	}
	var taskCount int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM tasks WHERE intervention_id = $1::uuid AND status <> 'skipped'`, interventionID).Scan(&taskCount); err != nil {
		return err
	}
	if taskCount == 0 {
		taskTypes := []string{"practice", "review", "reassessment"}
		tasks := []struct {
			title, description, success string
			minutes                     int
		}{
			{"growth.practice.math", "Complete a short set focused on " + diagnostic.WeakNodeTitle + ".", "The student records the working for each question.", 20},
			{"growth.practice.math", "Review one worked example and explain the first step aloud or in writing.", "The student identifies the relevant quantities or operation.", 15},
			{"growth.reassessment.math", "Complete an unseen 3-question check on the same skill.", "The follow-up check reaches at least 80% or remains explicitly unclear.", 20},
		}
		for position, task := range tasks {
			metadata, _ := json.Marshal(map[string]any{"code": task.title, "nodeKey": diagnostic.WeakNodeKey, "generatedBy": growthRuleVersion})
			if _, err := tx.Exec(ctx, `
				INSERT INTO tasks(family_id, student_id, goal_id, bottleneck_id, intervention_id, position, task_type, title, description, estimated_minutes, due_date, owner, success_criteria, metadata_json)
				VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8, $9, $10, CURRENT_DATE + 7, 'student', $11, $12::jsonb)`, familyID, studentID, goalID, bottleneckID, interventionID, position+1, taskTypes[position], task.title, task.description, task.minutes, task.success, metadata); err != nil {
				return err
			}
		}
	}
	return nil
}

type growthQueryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func readGrowth(ctx context.Context, queryer growthQueryer, familyID, studentID string) (GrowthDTO, error) {
	result := GrowthDTO{Status: "not_started", Gaps: []GapDTO{}, Bottlenecks: []BottleneckDTO{}, Tasks: []TaskDTO{}}
	rows, err := queryer.Query(ctx, `
		SELECT id::text, goal_id::text, requirement_id::text, gap_key, status, target_json, current_json, gap_value,
		       evidence_count, confidence, deadline, controllability, impact, urgency, rule_version, updated_at
		FROM gaps WHERE family_id = $1::uuid AND student_id = $2::uuid ORDER BY updated_at DESC`, familyID, studentID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var item GapDTO
		var target, current []byte
		var deadline *time.Time
		if err := rows.Scan(&item.ID, &item.GoalID, &item.RequirementID, &item.GapKey, &item.Status, &target, &current, &item.GapValue, &item.EvidenceCount, &item.Confidence, &deadline, &item.Controllability, &item.Impact, &item.Urgency, &item.RuleVersion, &item.UpdatedAt); err != nil {
			return result, err
		}
		if err := json.Unmarshal(target, &item.Target); err != nil {
			return result, err
		}
		if err := json.Unmarshal(current, &item.Current); err != nil {
			return result, err
		}
		if deadline != nil {
			value := deadline.Format("2006-01-02")
			item.Deadline = &value
		}
		result.Gaps = append(result.Gaps, item)
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	rows, err = queryer.Query(ctx, `
		SELECT id::text, goal_id::text, gap_id::text, category, state, rank, impact, urgency, controllability,
		       evidence_weight, priority_reason, hypothesis, evidence_json, updated_at
		FROM bottlenecks WHERE family_id = $1::uuid AND student_id = $2::uuid
		ORDER BY CASE WHEN state = 'active' THEN 0 WHEN state = 'observing' THEN 1 ELSE 2 END, rank, updated_at DESC`, familyID, studentID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var item BottleneckDTO
		var evidence []byte
		if err := rows.Scan(&item.ID, &item.GoalID, &item.GapID, &item.Category, &item.State, &item.Rank, &item.Impact, &item.Urgency, &item.Controllability, &item.EvidenceWeight, &item.PriorityReason, &item.Hypothesis, &evidence, &item.UpdatedAt); err != nil {
			return result, err
		}
		if err := json.Unmarshal(evidence, &item.Evidence); err != nil {
			return result, err
		}
		result.Bottlenecks = append(result.Bottlenecks, item)
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	if len(result.Bottlenecks) > 0 {
		for index := range result.Bottlenecks {
			if result.Bottlenecks[index].State == "active" && result.Bottlenecks[index].Rank == "primary" {
				result.ActiveBottleneck = &result.Bottlenecks[index]
				break
			}
		}
	}
	if result.ActiveBottleneck != nil {
		result.Status = "action_required"
		var intervention InterventionDTO
		var startDate, dueDate *time.Time
		err = queryer.QueryRow(ctx, `
			SELECT id::text, bottleneck_id::text, status, title, hypothesis, objective, success_criteria, reassessment, fallback,
			       load_minutes, owner, start_date, due_date, updated_at
			FROM interventions WHERE family_id = $1::uuid AND bottleneck_id = $2::uuid AND status IN ('draft', 'active')
			ORDER BY updated_at DESC LIMIT 1`, familyID, result.ActiveBottleneck.ID).Scan(&intervention.ID, &intervention.BottleneckID, &intervention.Status, &intervention.Title, &intervention.Hypothesis, &intervention.Objective, &intervention.SuccessCriteria, &intervention.Reassessment, &intervention.Fallback, &intervention.LoadMinutes, &intervention.Owner, &startDate, &dueDate, &intervention.UpdatedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			err = nil
		} else if err != nil {
			return result, err
		} else {
			if startDate != nil {
				value := startDate.Format("2006-01-02")
				intervention.StartDate = &value
			}
			if dueDate != nil {
				value := dueDate.Format("2006-01-02")
				intervention.DueDate = &value
			}
			result.Intervention = &intervention
			rows, err = queryer.Query(ctx, `
				SELECT id::text, goal_id::text, bottleneck_id::text, intervention_id::text, position, task_type, title, description,
				       status, estimated_minutes, due_date, owner, success_criteria, metadata_json, completed_at, updated_at
				FROM tasks WHERE family_id = $1::uuid AND intervention_id = $2::uuid ORDER BY position`, familyID, intervention.ID)
			if err != nil {
				return result, err
			}
			defer rows.Close()
			for rows.Next() {
				var task TaskDTO
				var due *time.Time
				var metadata []byte
				if err := rows.Scan(&task.ID, &task.GoalID, &task.BottleneckID, &task.InterventionID, &task.Position, &task.TaskType, &task.Title, &task.Description, &task.Status, &task.EstimatedMinutes, &due, &task.Owner, &task.SuccessCriteria, &metadata, &task.CompletedAt, &task.UpdatedAt); err != nil {
					return result, err
				}
				if err := json.Unmarshal(metadata, &task.Metadata); err != nil {
					return result, err
				}
				if due != nil {
					value := due.Format("2006-01-02")
					task.DueDate = &value
				}
				result.Tasks = append(result.Tasks, task)
			}
			if err := rows.Err(); err != nil {
				return result, err
			}
		}
	}
	if result.ActiveBottleneck == nil {
		for _, gap := range result.Gaps {
			if gap.GapKey == "subject_level_diagnostic" && gap.Status == "met" {
				result.Status = "evidence_collected"
				break
			}
		}
	}
	return result, nil
}

func (a *API) patchTask(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input growthTaskPatchRequest
	if err := growthDecodeJSON(w, r, &input); err != nil || strings.TrimSpace(input.ExpectedUpdatedAt) == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "TASK_REQUEST_INVALID", "Task update is invalid")
		return
	}
	if input.Status != "todo" && input.Status != "in_progress" && input.Status != "completed" && input.Status != "skipped" {
		httpx.WriteError(w, r, http.StatusBadRequest, "TASK_REQUEST_INVALID", "Task status is invalid")
		return
	}
	expectedUpdatedAt, err := time.Parse(time.RFC3339Nano, input.ExpectedUpdatedAt)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "TASK_REQUEST_INVALID", "Task version is invalid")
		return
	}
	taskID := chi.URLParam(r, "taskId")
	family, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "tasks.patch:" + taskID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if growthIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	if growthReplay(w, r, tx, replay) {
		return
	}
	var studentID, goalID, bottleneckID, interventionID string
	var updatedAt time.Time
	var taskType, taskCode string
	var role string
	var scopeJSON []byte
	err = tx.QueryRow(r.Context(), `
		SELECT t.student_id::text, t.goal_id::text, t.bottleneck_id::text, t.intervention_id::text, t.updated_at, fm.role, fm.scope_json, t.task_type, COALESCE(t.metadata_json->>'code', '')
		FROM tasks t JOIN family_memberships fm ON fm.family_id = t.family_id AND fm.user_id = $2::uuid AND fm.status = 'active'
		WHERE t.id = $1::uuid AND t.family_id = $3::uuid FOR UPDATE OF t, fm`, taskID, principal.User.ID, family.ID).Scan(&studentID, &goalID, &bottleneckID, &interventionID, &updatedAt, &role, &scopeJSON, &taskType, &taskCode)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "TASK_NOT_FOUND", "Growth task was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	if !familydomain.ScopeAllowsStudent(role, scopeJSON, studentID) || role != "family_owner" && role != "guardian" && role != "student" {
		httpx.WriteError(w, r, http.StatusForbidden, "GROWTH_WRITE_DENIED", "You do not have permission to update this task")
		return
	}
	if !updatedAt.Equal(expectedUpdatedAt) {
		httpx.WriteError(w, r, http.StatusConflict, "TASK_VERSION_CONFLICT", "This task changed. Reload before updating it again")
		return
	}
	if _, _, isLearning := learningTaskSpec(taskType, taskCode); isLearning {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "TASK_LEARNING_REQUIRED", "Learning task progress is updated by its learning session")
		return
	}
	_, err = tx.Exec(r.Context(), `
		UPDATE tasks SET status = $2, completed_at = CASE WHEN $2 = 'completed' THEN COALESCE(completed_at, now()) ELSE NULL END, updated_at = now()
		WHERE id = $1::uuid AND family_id = $3::uuid`, taskID, input.Status, family.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	growth, err := readGrowth(r.Context(), tx, family.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	if err := insertDecisionEvent(r.Context(), tx, family.ID, studentID, goalID, "task_updated", principal.User.ID, map[string]any{"taskId": taskID, "status": input.Status, "bottleneckId": bottleneckID, "interventionId": interventionID}); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	response := map[string]any{"data": growth}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "GROWTH_SERVICE_UNAVAILABLE", "Growth planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}
