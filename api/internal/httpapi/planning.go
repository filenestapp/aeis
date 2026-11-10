package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

const planningRuleVersion = "psle-2026.4"

var (
	errPlanningNotFound = errors.New("planning resource not found")
	errPlanningDenied   = errors.New("planning access denied")
)

type GoalRequirementDTO struct {
	ID              string         `json:"id"`
	RequirementKey  string         `json:"requirementKey"`
	Category        string         `json:"category"`
	Operator        string         `json:"operator"`
	Target          map[string]any `json:"target"`
	EffectiveYear   *int           `json:"effectiveYear,omitempty"`
	HardRequirement bool           `json:"hardRequirement"`
	EvidencePolicy  map[string]any `json:"evidencePolicy"`
	CreatedAt       time.Time      `json:"createdAt"`
}

type EducationGoalDTO struct {
	ID           string               `json:"id"`
	StudentID    string               `json:"studentId"`
	GoalType     string               `json:"goalType"`
	Target       map[string]any       `json:"target"`
	TargetDate   *string              `json:"targetDate,omitempty"`
	Owner        string               `json:"owner"`
	State        string               `json:"state"`
	Priority     string               `json:"priority"`
	Reason       *string              `json:"reason,omitempty"`
	RuleVersion  string               `json:"ruleVersion"`
	Version      int                  `json:"version"`
	Requirements []GoalRequirementDTO `json:"requirements"`
	CreatedAt    time.Time            `json:"createdAt"`
	UpdatedAt    time.Time            `json:"updatedAt"`
}

type PlanVersionDTO struct {
	ID              string          `json:"id"`
	Version         int             `json:"version"`
	Snapshot        json.RawMessage `json:"snapshot"`
	Diff            map[string]any  `json:"diff"`
	GeneratedReason string          `json:"generatedReason"`
	DataAsOf        *time.Time      `json:"dataAsOf,omitempty"`
	CreatedAt       time.Time       `json:"createdAt"`
}

type DecisionPlanDTO struct {
	ID             string          `json:"id"`
	StudentID      string          `json:"studentId"`
	GoalID         string          `json:"goalId"`
	Scenario       string          `json:"scenario"`
	Status         string          `json:"status"`
	RuleVersion    string          `json:"ruleVersion"`
	CurrentVersion int             `json:"currentVersion"`
	Current        *PlanVersionDTO `json:"current,omitempty"`
	CreatedAt      time.Time       `json:"createdAt"`
	UpdatedAt      time.Time       `json:"updatedAt"`
}

type planningCreateGoalRequest struct {
	GoalType     string                     `json:"goalType"`
	Target       map[string]any             `json:"target"`
	TargetDate   *string                    `json:"targetDate,omitempty"`
	Owner        string                     `json:"owner"`
	Priority     string                     `json:"priority"`
	Reason       *string                    `json:"reason,omitempty"`
	RuleVersion  string                     `json:"ruleVersion,omitempty"`
	Requirements []planningRequirementInput `json:"requirements,omitempty"`
}

type planningRequirementInput struct {
	RequirementKey  string         `json:"requirementKey"`
	Category        string         `json:"category"`
	Operator        string         `json:"operator"`
	Target          map[string]any `json:"target"`
	EffectiveYear   *int           `json:"effectiveYear,omitempty"`
	HardRequirement bool           `json:"hardRequirement"`
	EvidencePolicy  map[string]any `json:"evidencePolicy"`
}

type planningGoalPatchRequest struct {
	ExpectedVersion int     `json:"expectedVersion"`
	State           *string `json:"state,omitempty"`
	Priority        *string `json:"priority,omitempty"`
	Reason          *string `json:"reason,omitempty"`
	TargetDate      *string `json:"targetDate,omitempty"`
}

type planningCreatePlanRequest struct {
	GoalID   string `json:"goalId"`
	Scenario string `json:"scenario,omitempty"`
	Message  string `json:"message,omitempty"`
}

type planningVersionRequest struct {
	Message                string `json:"message,omitempty"`
	ExpectedVersion        *int   `json:"expectedVersion,omitempty"`
	ExpectedProfileVersion *int   `json:"expectedProfileVersion,omitempty"`
}

func (a *API) registerPlanningRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Post("/students/{studentId}/goals", a.createGoal)
	r.With(authService.RequireSession).Get("/students/{studentId}/goals", a.listGoals)
	r.With(authService.RequireSession).Patch("/goals/{goalId}", a.patchGoal)
	r.With(authService.RequireSession).Post("/students/{studentId}/plans", a.createPlan)
	r.With(authService.RequireSession).Get("/students/{studentId}/plans", a.getStudentPlan)
	r.With(authService.RequireSession).Get("/students/{studentId}/plan", a.getStudentPlan)
	r.With(authService.RequireSession).Get("/plans/{planId}/versions", a.listPlanVersions)
	r.With(authService.RequireSession).Post("/plans/{planId}/versions:preview", a.previewPlanVersion)
	r.With(authService.RequireSession).Post("/plans/{planId}/versions:confirm", a.confirmPlanVersion)
}

func planningDecodeJSON(w http.ResponseWriter, r *http.Request, destination any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return errors.New("request body must contain one JSON value")
	}
	return nil
}

func writePlanningIdempotencyError(w http.ResponseWriter, r *http.Request, err error) bool {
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

func planningReplay(w http.ResponseWriter, r *http.Request, tx pgx.Tx, replay *idempotency.Replay) bool {
	if replay == nil {
		return false
	}
	var payload any
	if json.Unmarshal(replay.Body, &payload) != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return true
	}
	httpx.WriteJSON(w, replay.Status, payload)
	return true
}

func (a *API) planningFamily(ctx context.Context, userID string) (family.FamilyDTO, error) {
	if a.family == nil {
		return family.FamilyDTO{}, errors.New("family service is not configured")
	}
	return a.family.Current(ctx, userID)
}

func (a *API) planningMembership(ctx context.Context, userID, studentID string, write bool) (family.FamilyDTO, error) {
	currentFamily, err := a.planningFamily(ctx, userID)
	if err != nil {
		return family.FamilyDTO{}, err
	}
	var role string
	var scopeJSON []byte
	err = a.db.QueryRow(ctx, `
		SELECT fm.role, fm.scope_json
		FROM family_memberships fm
		JOIN students s ON s.family_id = fm.family_id
		JOIN families f ON f.id = fm.family_id
		WHERE fm.user_id = $1::uuid AND fm.family_id = $2::uuid
		  AND fm.status = 'active' AND f.status = 'active'
		  AND s.id = $3::uuid AND s.status <> 'deleted'`, userID, currentFamily.ID, studentID).Scan(&role, &scopeJSON)
	if errors.Is(err, pgx.ErrNoRows) {
		return family.FamilyDTO{}, errPlanningNotFound
	}
	if err != nil {
		return family.FamilyDTO{}, err
	}
	if !family.ScopeAllowsStudent(role, scopeJSON, studentID) {
		return family.FamilyDTO{}, errPlanningNotFound
	}
	if write && role != "family_owner" && role != "guardian" {
		return family.FamilyDTO{}, errPlanningDenied
	}
	return currentFamily, nil
}

func validateGoalRequest(input planningCreateGoalRequest) (planningCreateGoalRequest, error) {
	validTypes := map[string]bool{"secondary_school": true, "pathway": true, "course": true, "skill": true, "application": true}
	if !validTypes[input.GoalType] {
		return input, errors.New("goalType is invalid")
	}
	if input.Owner == "" {
		input.Owner = "shared"
	}
	if input.Priority == "" {
		input.Priority = "primary"
	}
	if input.Owner != "student" && input.Owner != "parent" && input.Owner != "shared" {
		return input, errors.New("owner is invalid")
	}
	if input.Priority != "primary" && input.Priority != "alternative" && input.Priority != "exploration" {
		return input, errors.New("priority is invalid")
	}
	if input.Target == nil {
		input.Target = map[string]any{}
	}
	targetBytes, err := json.Marshal(input.Target)
	if err != nil || len(targetBytes) > 8<<10 {
		return input, errors.New("target is invalid")
	}
	if input.Reason != nil {
		trimmed := strings.TrimSpace(*input.Reason)
		if len(trimmed) > 2000 {
			return input, errors.New("reason is too long")
		}
		*input.Reason = trimmed
	}
	if input.TargetDate != nil {
		if _, err := time.Parse("2006-01-02", *input.TargetDate); err != nil {
			return input, errors.New("targetDate must use YYYY-MM-DD")
		}
	}
	if input.RuleVersion == "" {
		input.RuleVersion = planningRuleVersion
	}
	if len(input.RuleVersion) > 80 || strings.TrimSpace(input.RuleVersion) == "" {
		return input, errors.New("ruleVersion is invalid")
	}
	if len(input.Requirements) > 12 {
		return input, errors.New("too many requirements")
	}
	seen := map[string]bool{}
	for index, requirement := range input.Requirements {
		key := strings.TrimSpace(requirement.RequirementKey)
		if key == "" || len(key) > 120 || seen[key] {
			return input, errors.New("requirementKey is invalid")
		}
		seen[key] = true
		if requirement.Target == nil {
			requirement.Target = map[string]any{}
		}
		if requirement.EvidencePolicy == nil {
			requirement.EvidencePolicy = map[string]any{}
		}
		if !map[string]bool{"eligibility": true, "academic": true, "interest_fit": true, "cca_portfolio": true, "logistics": true, "process": true}[requirement.Category] {
			return input, errors.New("requirement category is invalid")
		}
		if !map[string]bool{"equals": true, "in": true, "gte": true, "lte": true, "between": true, "known": true, "stable": true, "complete": true}[requirement.Operator] {
			return input, errors.New("requirement operator is invalid")
		}
		if requirement.EffectiveYear != nil && (*requirement.EffectiveYear < 2000 || *requirement.EffectiveYear > 2200) {
			return input, errors.New("requirement effectiveYear is invalid")
		}
		input.Requirements[index] = requirement
	}
	return input, nil
}

func (a *API) createGoal(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input planningCreateGoalRequest
	if err := planningDecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "GOAL_REQUEST_INVALID", "Goal request is invalid")
		return
	}
	input, err := validateGoalRequest(input)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "GOAL_REQUEST_INVALID", "Goal request is invalid")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	currentFamily, err := a.planningMembership(r.Context(), principal.User.ID, studentID, true)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if errors.Is(err, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "PLANNING_WRITE_DENIED", "You do not have permission to change this plan")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "goals.create:" + studentID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if writePlanningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if planningReplay(w, r, tx, replay) {
		return
	}
	goal, err := insertGoal(r.Context(), tx, currentFamily.ID, studentID, principal.User.ID, input)
	if err != nil {
		if strings.Contains(err.Error(), "education_goals_primary_active_idx") {
			httpx.WriteError(w, r, http.StatusConflict, "PRIMARY_GOAL_EXISTS", "This student already has a primary active goal")
			return
		}
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if err = insertDecisionEvent(r.Context(), tx, currentFamily.ID, studentID, goal.ID, "goal_created", principal.User.ID, map[string]any{"goalType": input.GoalType, "priority": input.Priority}); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	response := map[string]any{"data": goal}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusCreated, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, response)
}

func insertGoal(ctx context.Context, tx pgx.Tx, familyID, studentID, userID string, input planningCreateGoalRequest) (EducationGoalDTO, error) {
	targetJSON, _ := json.Marshal(input.Target)
	var goalID string
	err := tx.QueryRow(ctx, `
		INSERT INTO education_goals(family_id, student_id, goal_type, target_json, target_date, owner, priority, reason, rule_version, created_by_user_id)
		VALUES ($1::uuid, $2::uuid, $3, $4::jsonb, $5::date, $6, $7, $8, $9, $10::uuid)
		RETURNING id::text`, familyID, studentID, input.GoalType, targetJSON, input.TargetDate, input.Owner, input.Priority, input.Reason, input.RuleVersion, userID).Scan(&goalID)
	if err != nil {
		return EducationGoalDTO{}, err
	}
	for _, requirement := range input.Requirements {
		targetJSON, _ := json.Marshal(requirement.Target)
		evidenceJSON, _ := json.Marshal(requirement.EvidencePolicy)
		if _, err = tx.Exec(ctx, `
			INSERT INTO goal_requirements(goal_id, requirement_key, category, operator, target_json, effective_year, hard_requirement, evidence_policy_json)
			VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb)`, goalID, requirement.RequirementKey, requirement.Category, requirement.Operator, targetJSON, requirement.EffectiveYear, requirement.HardRequirement, evidenceJSON); err != nil {
			return EducationGoalDTO{}, err
		}
	}
	return readGoal(ctx, tx, familyID, goalID)
}

func readGoal(ctx context.Context, queryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, familyID, goalID string) (EducationGoalDTO, error) {
	var goal EducationGoalDTO
	var targetJSON []byte
	var targetDate *time.Time
	if err := queryer.QueryRow(ctx, `
		SELECT id::text, student_id::text, goal_type, target_json, target_date, owner, state, priority, reason, rule_version, version, created_at, updated_at
		FROM education_goals WHERE id = $1::uuid AND family_id = $2::uuid`, goalID, familyID).Scan(
		&goal.ID, &goal.StudentID, &goal.GoalType, &targetJSON, &targetDate, &goal.Owner, &goal.State, &goal.Priority, &goal.Reason, &goal.RuleVersion, &goal.Version, &goal.CreatedAt, &goal.UpdatedAt); err != nil {
		return EducationGoalDTO{}, err
	}
	if err := json.Unmarshal(targetJSON, &goal.Target); err != nil {
		return EducationGoalDTO{}, err
	}
	if targetDate != nil {
		value := targetDate.Format("2006-01-02")
		goal.TargetDate = &value
	}
	goal.Requirements = []GoalRequirementDTO{}
	rows, err := queryer.Query(ctx, `
		SELECT id::text, requirement_key, category, operator, target_json, effective_year, hard_requirement, evidence_policy_json, created_at
		FROM goal_requirements WHERE goal_id = $1::uuid ORDER BY created_at, requirement_key`, goalID)
	if err != nil {
		return EducationGoalDTO{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var item GoalRequirementDTO
		var target, evidence []byte
		if err := rows.Scan(&item.ID, &item.RequirementKey, &item.Category, &item.Operator, &target, &item.EffectiveYear, &item.HardRequirement, &evidence, &item.CreatedAt); err != nil {
			return EducationGoalDTO{}, err
		}
		if err := json.Unmarshal(target, &item.Target); err != nil {
			return EducationGoalDTO{}, err
		}
		if err := json.Unmarshal(evidence, &item.EvidencePolicy); err != nil {
			return EducationGoalDTO{}, err
		}
		goal.Requirements = append(goal.Requirements, item)
	}
	return goal, rows.Err()
}

func (a *API) listGoals(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	currentFamily, err := a.planningMembership(r.Context(), principal.User.ID, studentID, false)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	rows, err := a.db.Query(r.Context(), `SELECT id::text FROM education_goals WHERE family_id = $1::uuid AND student_id = $2::uuid ORDER BY CASE state WHEN 'active' THEN 0 WHEN 'candidate' THEN 1 ELSE 2 END, priority, updated_at DESC`, currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	defer rows.Close()
	goals := []EducationGoalDTO{}
	for rows.Next() {
		var goalID string
		if err := rows.Scan(&goalID); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
			return
		}
		goal, err := readGoal(r.Context(), a.db, currentFamily.ID, goalID)
		if err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
			return
		}
		goals = append(goals, goal)
	}
	if err := rows.Err(); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"goals": goals}})
}

func (a *API) patchGoal(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input planningGoalPatchRequest
	if err := planningDecodeJSON(w, r, &input); err != nil || input.ExpectedVersion < 1 {
		httpx.WriteError(w, r, http.StatusBadRequest, "GOAL_REQUEST_INVALID", "Goal update is invalid")
		return
	}
	if input.State != nil && !map[string]bool{"exploring": true, "candidate": true, "active": true, "at_risk": true, "achieved": true, "archived": true}[*input.State] {
		httpx.WriteError(w, r, http.StatusBadRequest, "GOAL_REQUEST_INVALID", "Goal state is invalid")
		return
	}
	if input.Priority != nil && !map[string]bool{"primary": true, "alternative": true, "exploration": true}[*input.Priority] {
		httpx.WriteError(w, r, http.StatusBadRequest, "GOAL_REQUEST_INVALID", "Goal priority is invalid")
		return
	}
	if input.TargetDate != nil {
		if _, err := time.Parse("2006-01-02", *input.TargetDate); err != nil {
			httpx.WriteError(w, r, http.StatusBadRequest, "GOAL_REQUEST_INVALID", "Target date is invalid")
			return
		}
	}
	goalID := chi.URLParam(r, "goalId")
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "goals.patch:" + goalID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if writePlanningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if planningReplay(w, r, tx, replay) {
		return
	}
	var studentID string
	var role string
	var storedVersion int
	err = tx.QueryRow(r.Context(), `
		SELECT g.student_id::text, fm.role, g.version
		FROM education_goals g
		JOIN family_memberships fm ON fm.family_id = g.family_id AND fm.user_id = $2::uuid AND fm.status = 'active'
		WHERE g.id = $1::uuid AND g.family_id = $3::uuid`, goalID, principal.User.ID, currentFamily.ID).Scan(&studentID, &role, &storedVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "GOAL_NOT_FOUND", "Education goal was not found")
		return
	}
	if err != nil || (role != "family_owner" && role != "guardian") {
		httpx.WriteError(w, r, http.StatusForbidden, "PLANNING_WRITE_DENIED", "You do not have permission to change this plan")
		return
	}
	if storedVersion != input.ExpectedVersion {
		httpx.WriteError(w, r, http.StatusConflict, "GOAL_VERSION_CONFLICT", "The goal changed. Reload before saving again")
		return
	}
	_, err = tx.Exec(r.Context(), `
		UPDATE education_goals SET
			state = COALESCE($3, state), priority = COALESCE($4, priority), reason = COALESCE($5, reason),
			target_date = CASE WHEN $6 THEN $7::date ELSE target_date END,
			archived_at = CASE WHEN $3 = 'archived' THEN COALESCE(archived_at, now()) WHEN $3 IS NOT NULL THEN NULL ELSE archived_at END,
			version = version + 1, updated_at = now()
		WHERE id = $1::uuid AND family_id = $2::uuid`, goalID, currentFamily.ID, input.State, input.Priority, input.Reason, input.TargetDate != nil, input.TargetDate)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	goal, err := readGoal(r.Context(), tx, currentFamily.ID, goalID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if err = insertDecisionEvent(r.Context(), tx, currentFamily.ID, studentID, goalID, "goal_updated", principal.User.ID, map[string]any{"version": goal.Version}); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	response := map[string]any{"data": goal}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func (a *API) createPlan(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input planningCreatePlanRequest
	if err := planningDecodeJSON(w, r, &input); err != nil || strings.TrimSpace(input.GoalID) == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "PLAN_REQUEST_INVALID", "Plan request is invalid")
		return
	}
	if input.Scenario == "" {
		input.Scenario = "psle"
	}
	if input.Scenario != "psle" {
		httpx.WriteError(w, r, http.StatusBadRequest, "PLAN_SCENARIO_UNSUPPORTED", "This planning scenario is not available yet")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	currentFamily, err := a.planningMembership(r.Context(), principal.User.ID, studentID, true)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if errors.Is(err, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "PLANNING_WRITE_DENIED", "You do not have permission to change this plan")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	goal, err := readGoal(r.Context(), a.db, currentFamily.ID, input.GoalID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "GOAL_NOT_FOUND", "Education goal was not found")
		return
	}
	if err != nil || goal.StudentID != studentID {
		httpx.WriteError(w, r, http.StatusNotFound, "GOAL_NOT_FOUND", "Education goal was not found")
		return
	}
	profile, err := a.planProfile(r.Context(), currentFamily.ID, studentID)
	if errors.Is(err, errPlanStageUnsupported) {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_STAGE_UNSUPPORTED", "PSLE planning supports P5 and P6; select an appropriate pathway for another stage")
		return
	}
	if errors.Is(err, errPlanEvidenceUnknown) {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_EVIDENCE_INSUFFICIENT", "Check the stored PSLE estimate; it must be a whole-number AL score from 4 to 32 or unknown")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_PROFILE_INVALID", "The student profile cannot create a PSLE plan yet")
		return
	}
	plan, err := a.generateStudentPlan(r.Context(), profile, input.Message)
	if errors.Is(err, errInsufficientPlanCandidates) {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_CANDIDATES_INSUFFICIENT", "There is not enough current data to create six recommendations")
		return
	}
	if err != nil {
		slog.Error("Student plan generation failed", "error", err)
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "plans.create:" + studentID + ":" + input.GoalID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if writePlanningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if planningReplay(w, r, tx, replay) {
		return
	}
	planDTO, version, err := persistPlan(r.Context(), tx, currentFamily.ID, studentID, input.GoalID, principal.User.ID, "generated", plan)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	metadata, _ := json.Marshal(map[string]any{"scenario": input.Scenario, "version": version.Version})
	if err = insertDecisionEventWithRefs(r.Context(), tx, currentFamily.ID, studentID, input.GoalID, planDTO.ID, version.ID, "plan_generated", principal.User.ID, metadata); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	response := map[string]any{"data": map[string]any{"plan": planDTO, "version": version}}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusCreated, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, response)
}

var errPlanEvidenceUnknown = errors.New("plan evidence is unknown")
var errPlanStageUnsupported = errors.New("student stage is not supported by PSLE planning")

func (a *API) planProfile(ctx context.Context, familyID, studentID string) (PSLEPlanProfile, error) {
	var stage, displayName string
	var profileVersion int
	if err := a.db.QueryRow(ctx, `SELECT COALESCE(current_stage, ''), display_name, profile_version FROM students WHERE id = $1::uuid AND family_id = $2::uuid AND status <> 'deleted'`, studentID, familyID).Scan(&stage, &displayName, &profileVersion); errors.Is(err, pgx.ErrNoRows) {
		return PSLEPlanProfile{}, errPlanningNotFound
	} else if err != nil {
		return PSLEPlanProfile{}, err
	}
	profile := PSLEPlanProfile{Stage: stage, Ambition: "balanced", StudentLabel: displayName, ProfileVersion: profileVersion}
	rows, err := a.db.Query(ctx, `
		SELECT field_key, value_status, value_json
		FROM student_profile_fields
		WHERE student_id = $1::uuid
		  AND field_key IN ('estimated_psle_score', 'postal_code', 'citizenship', 'student_gender', 'planning_priority', 'target_school', 'target_school_slug', 'subject_als', 'weekly_study_minutes')
		  AND (field_key, field_version) IN (
			SELECT field_key, max(field_version) FROM student_profile_fields WHERE student_id = $1::uuid GROUP BY field_key)`, studentID)
	if err != nil {
		return PSLEPlanProfile{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var key, status string
		var value []byte
		if err := rows.Scan(&key, &status, &value); err != nil {
			return PSLEPlanProfile{}, err
		}
		if status != "known" || len(value) == 0 {
			continue
		}
		switch key {
		case "estimated_psle_score":
			var score float64
			if err := json.Unmarshal(value, &score); err != nil {
				return PSLEPlanProfile{}, errPlanEvidenceUnknown
			}
			if score < 4 || score > 32 || score != float64(int(score)) {
				return PSLEPlanProfile{}, errPlanEvidenceUnknown
			}
			profile.ScoreLow, profile.ScoreHigh = int(score), int(score)
		case "postal_code":
			_ = json.Unmarshal(value, &profile.PostalCode)
		case "citizenship":
			_ = json.Unmarshal(value, &profile.Citizenship)
		case "student_gender":
			_ = json.Unmarshal(value, &profile.StudentGender)
		case "planning_priority":
			var priority string
			_ = json.Unmarshal(value, &priority)
			switch priority {
			case "more_reach":
				profile.Ambition = "more_reach"
			case "safer":
				profile.Ambition = "safer"
			}
		case "target_school":
			_ = json.Unmarshal(value, &profile.TargetSchool)
		case "target_school_slug":
			_ = json.Unmarshal(value, &profile.TargetSchoolSlug)
		case "subject_als":
			_ = json.Unmarshal(value, &profile.SubjectALs)
		case "weekly_study_minutes":
			_ = json.Unmarshal(value, &profile.WeeklyStudyMinutes)
		}
	}
	if err := rows.Err(); err != nil {
		return PSLEPlanProfile{}, err
	}
	if profile.Stage != "p6" && profile.Stage != "p5" {
		return PSLEPlanProfile{}, errPlanStageUnsupported
	}
	if err := a.db.QueryRow(ctx, `SELECT count(*)::int FROM learning_sessions WHERE family_id=$1::uuid AND student_id=$2::uuid AND status='graded' AND completed_at >= now()-interval '30 days'`, familyID, studentID).Scan(&profile.CompletedLearningSessions); err != nil {
		return PSLEPlanProfile{}, err
	}
	profile.LearningEvidence, err = readMasterySnapshots(ctx, a.db, familyID, studentID)
	if err != nil {
		return PSLEPlanProfile{}, err
	}
	return profile, nil
}

func diffPlan(previous *PSLEDecisionPlan, current PSLEDecisionPlan) map[string]any {
	if previous == nil {
		return map[string]any{"kind": "initial", "previousVersion": nil, "recommendationChanges": len(current.Recommendations)}
	}
	previousBands := map[string]string{}
	for _, item := range previous.Recommendations {
		previousBands[item.Slug] = item.Band
	}
	added, removed, changed := 0, 0, 0
	seen := map[string]bool{}
	for _, item := range current.Recommendations {
		seen[item.Slug] = true
		band, exists := previousBands[item.Slug]
		if !exists {
			added++
		} else if band != item.Band {
			changed++
		}
	}
	for slug := range previousBands {
		if !seen[slug] {
			removed++
		}
	}
	return map[string]any{"kind": "regenerated", "previousVersion": previous.Version, "addedRecommendations": added, "removedRecommendations": removed, "changedBands": changed}
}

func persistPlan(ctx context.Context, tx pgx.Tx, familyID, studentID, goalID, userID, reason string, plan PSLEDecisionPlan) (DecisionPlanDTO, PlanVersionDTO, error) {
	var goalState string
	if err := tx.QueryRow(ctx, `SELECT state FROM education_goals WHERE id = $1::uuid AND family_id = $2::uuid FOR UPDATE`, goalID, familyID).Scan(&goalState); err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	if goalState == "archived" || goalState == "achieved" {
		return DecisionPlanDTO{}, PlanVersionDTO{}, errPlanningDenied
	}
	var planID string
	var currentVersion int
	err := tx.QueryRow(ctx, `
		SELECT id::text, current_version FROM decision_plans
		WHERE family_id = $1::uuid AND student_id = $2::uuid AND goal_id = $3::uuid AND scenario = 'psle' AND status IN ('draft', 'active')
		FOR UPDATE`, familyID, studentID, goalID).Scan(&planID, &currentVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO decision_plans(family_id, student_id, goal_id, scenario, status, rule_version, created_by_user_id)
			VALUES ($1::uuid, $2::uuid, $3::uuid, 'psle', 'draft', $4, $5::uuid)
			RETURNING id::text, current_version`, familyID, studentID, goalID, planningRuleVersion, userID).Scan(&planID, &currentVersion)
	}
	if err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	plan.Version = currentVersion + 1
	snapshot, err := json.Marshal(plan)
	if err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	var previous *PSLEDecisionPlan
	if currentVersion > 0 {
		var previousJSON []byte
		if err := tx.QueryRow(ctx, `SELECT snapshot_json FROM plan_versions WHERE plan_id = $1::uuid AND version = $2`, planID, currentVersion).Scan(&previousJSON); err != nil {
			return DecisionPlanDTO{}, PlanVersionDTO{}, err
		}
		var parsed PSLEDecisionPlan
		if json.Unmarshal(previousJSON, &parsed) == nil {
			previous = &parsed
		}
	}
	diffJSON, _ := json.Marshal(diffPlan(previous, plan))
	var versionID string
	var createdAt time.Time
	var dataAsOf *time.Time
	if !plan.DataAsOf.IsZero() {
		dataAsOf = &plan.DataAsOf
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO plan_versions(plan_id, version, snapshot_json, diff_json, generated_reason, data_as_of, created_by_user_id)
		VALUES ($1::uuid, $2, $3::jsonb, $4::jsonb, $5, $6, $7::uuid)
		RETURNING id::text, created_at`, planID, plan.Version, snapshot, diffJSON, reason, dataAsOf, userID).Scan(&versionID, &createdAt)
	if err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	for position, recommendation := range plan.Recommendations {
		explanation, _ := json.Marshal(map[string]any{"changed": recommendation.Changed, "planningArea": recommendation.PlanningArea, "gender": recommendation.Gender})
		evidence, _ := json.Marshal(recommendation.Evidence)
		if _, err := tx.Exec(ctx, `
			INSERT INTO plan_recommendations(plan_version_id, position, institution_id, recommendation_key, band, programme, cutoff_low, cutoff_high, academic_year, trend, confidence, explanation_json, evidence_json)
			VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb)`, versionID, position+1, recommendation.InstitutionID, recommendation.Slug, recommendation.Band, recommendation.Programme, recommendation.CutoffLow, recommendation.CutoffHigh, recommendation.AcademicYear, recommendation.Trend, recommendation.Confidence, explanation, evidence); err != nil {
			return DecisionPlanDTO{}, PlanVersionDTO{}, err
		}
	}
	for position, risk := range plan.Risks {
		severity := risk.Severity
		if severity == "warning" {
			severity = "medium"
		}
		if severity != "info" && severity != "low" && severity != "medium" && severity != "high" && severity != "blocking" {
			severity = "medium"
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO plan_risks(plan_version_id, position, code, severity, description, details_json)
			VALUES ($1::uuid, $2, $3, $4, $5, '{}'::jsonb)`, versionID, position+1, risk.Code, severity, risk.Description); err != nil {
			return DecisionPlanDTO{}, PlanVersionDTO{}, err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE decision_plans SET status = 'active', current_version = $2, rule_version = $3, updated_at = now() WHERE id = $1::uuid`, planID, plan.Version, planningRuleVersion); err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	if _, err := tx.Exec(ctx, `UPDATE education_goals SET state = CASE WHEN state = 'exploring' THEN 'active' ELSE state END, updated_at = now() WHERE id = $1::uuid AND family_id = $2::uuid`, goalID, familyID); err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	if err := ensureGrowthPlan(ctx, tx, familyID, studentID, goalID); err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	planDTO, err := readPlan(ctx, tx, familyID, planID)
	if err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	versionDTO := PlanVersionDTO{ID: versionID, Version: plan.Version, Snapshot: snapshot, Diff: map[string]any{}, GeneratedReason: reason, DataAsOf: dataAsOf, CreatedAt: createdAt}
	if err := json.Unmarshal(diffJSON, &versionDTO.Diff); err != nil {
		return DecisionPlanDTO{}, PlanVersionDTO{}, err
	}
	planDTO.Current = &versionDTO
	return planDTO, versionDTO, nil
}

func readPlanVersion(ctx context.Context, queryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, planID string, version int) (PlanVersionDTO, error) {
	var result PlanVersionDTO
	var snapshot, diff []byte
	if err := queryer.QueryRow(ctx, `
		SELECT id::text, version, snapshot_json, diff_json, generated_reason, data_as_of, created_at
		FROM plan_versions WHERE plan_id = $1::uuid AND version = $2`, planID, version).Scan(&result.ID, &result.Version, &snapshot, &diff, &result.GeneratedReason, &result.DataAsOf, &result.CreatedAt); err != nil {
		return PlanVersionDTO{}, err
	}
	result.Snapshot = json.RawMessage(snapshot)
	if err := json.Unmarshal(diff, &result.Diff); err != nil {
		return PlanVersionDTO{}, err
	}
	return result, nil
}

func readPlan(ctx context.Context, queryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, familyID, planID string) (DecisionPlanDTO, error) {
	var result DecisionPlanDTO
	if err := queryer.QueryRow(ctx, `
		SELECT id::text, student_id::text, goal_id::text, scenario, status, rule_version, current_version, created_at, updated_at
		FROM decision_plans WHERE id = $1::uuid AND family_id = $2::uuid`, planID, familyID).Scan(&result.ID, &result.StudentID, &result.GoalID, &result.Scenario, &result.Status, &result.RuleVersion, &result.CurrentVersion, &result.CreatedAt, &result.UpdatedAt); err != nil {
		return DecisionPlanDTO{}, err
	}
	if result.CurrentVersion > 0 {
		version, err := readPlanVersion(ctx, queryer, planID, result.CurrentVersion)
		if err != nil {
			return DecisionPlanDTO{}, err
		}
		result.Current = &version
	}
	return result, nil
}

func insertDecisionEvent(ctx context.Context, tx pgx.Tx, familyID, studentID, resourceID, eventType, userID string, metadata map[string]any) error {
	metadataJSON, _ := json.Marshal(metadata)
	return insertDecisionEventWithRefs(ctx, tx, familyID, studentID, resourceID, nil, nil, eventType, userID, metadataJSON)
}

func insertDecisionEventWithRefs(ctx context.Context, tx pgx.Tx, familyID, studentID string, goalID, planID, versionID any, eventType, userID string, metadata []byte) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO decision_events(family_id, student_id, goal_id, plan_id, plan_version_id, event_type, metadata_json, actor_user_id)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7::jsonb, $8::uuid)`, familyID, studentID, goalID, planID, versionID, eventType, metadata, userID)
	return err
}

func (a *API) getStudentPlan(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	currentFamily, err := a.planningMembership(r.Context(), principal.User.ID, studentID, false)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	var planID string
	err = a.db.QueryRow(r.Context(), `
		SELECT id::text FROM decision_plans WHERE family_id = $1::uuid AND student_id = $2::uuid AND status IN ('draft', 'active') ORDER BY updated_at DESC LIMIT 1`, currentFamily.ID, studentID).Scan(&planID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"plan": nil}})
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	plan, err := readPlan(r.Context(), a.db, currentFamily.ID, planID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	goal, err := readGoal(r.Context(), a.db, currentFamily.ID, plan.GoalID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"plan": plan, "goal": goal}})
}

func (a *API) listPlanVersions(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	planID := chi.URLParam(r, "planId")
	var studentID string
	err = a.db.QueryRow(r.Context(), `SELECT student_id::text FROM decision_plans WHERE id = $1::uuid AND family_id = $2::uuid`, planID, currentFamily.ID).Scan(&studentID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "PLAN_NOT_FOUND", "Education plan was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if _, err := a.planningMembership(r.Context(), principal.User.ID, studentID, false); err != nil {
		httpx.WriteError(w, r, http.StatusNotFound, "PLAN_NOT_FOUND", "Education plan was not found")
		return
	}
	rows, err := a.db.Query(r.Context(), `SELECT version FROM plan_versions WHERE plan_id = $1::uuid ORDER BY version DESC`, planID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	defer rows.Close()
	versions := []PlanVersionDTO{}
	for rows.Next() {
		var version int
		if err := rows.Scan(&version); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
			return
		}
		item, err := readPlanVersion(r.Context(), a.db, planID, version)
		if err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
			return
		}
		versions = append(versions, item)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"planId": planID, "studentId": studentID, "versions": versions}})
}

func (a *API) previewPlanVersion(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input planningVersionRequest
	if err := planningDecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "PLAN_REQUEST_INVALID", "Plan preview request is invalid")
		return
	}
	planID := chi.URLParam(r, "planId")
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	var studentID, goalID string
	if err = a.db.QueryRow(r.Context(), `SELECT student_id::text, goal_id::text FROM decision_plans WHERE id = $1::uuid AND family_id = $2::uuid`, planID, currentFamily.ID).Scan(&studentID, &goalID); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "PLAN_NOT_FOUND", "Education plan was not found")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if _, err := a.planningMembership(r.Context(), principal.User.ID, studentID, true); err != nil {
		httpx.WriteError(w, r, http.StatusForbidden, "PLANNING_WRITE_DENIED", "You do not have permission to change this plan")
		return
	}
	profile, err := a.planProfile(r.Context(), currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_EVIDENCE_INSUFFICIENT", "Current evidence is not sufficient for a preview")
		return
	}
	plan, err := a.generateStudentPlan(r.Context(), profile, input.Message)
	if errors.Is(err, errInsufficientPlanCandidates) {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_CANDIDATES_INSUFFICIENT", "There is not enough current data to create six recommendations")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_PROFILE_INVALID", "The student profile cannot create a PSLE plan yet")
		return
	}
	var currentVersion int
	_ = a.db.QueryRow(r.Context(), `SELECT current_version FROM decision_plans WHERE id = $1::uuid`, planID).Scan(&currentVersion)
	plan.Version = currentVersion + 1
	planJSON, _ := json.Marshal(plan)
	goal, _ := readGoal(r.Context(), a.db, currentFamily.ID, goalID)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"planId": planID, "goal": goal, "preview": json.RawMessage(planJSON), "persisted": false}})
}

func (a *API) confirmPlanVersion(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input planningVersionRequest
	if err := planningDecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "PLAN_REQUEST_INVALID", "Plan confirmation request is invalid")
		return
	}
	planID := chi.URLParam(r, "planId")
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	var studentID, goalID string
	if err = a.db.QueryRow(r.Context(), `SELECT student_id::text, goal_id::text FROM decision_plans WHERE id = $1::uuid AND family_id = $2::uuid`, planID, currentFamily.ID).Scan(&studentID, &goalID); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "PLAN_NOT_FOUND", "Education plan was not found")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if _, err := a.planningMembership(r.Context(), principal.User.ID, studentID, true); err != nil {
		httpx.WriteError(w, r, http.StatusForbidden, "PLANNING_WRITE_DENIED", "You do not have permission to change this plan")
		return
	}
	profile, err := a.planProfile(r.Context(), currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_EVIDENCE_INSUFFICIENT", "Current evidence is not sufficient for confirmation")
		return
	}
	plan, err := a.generateStudentPlan(r.Context(), profile, input.Message)
	if errors.Is(err, errInsufficientPlanCandidates) {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_CANDIDATES_INSUFFICIENT", "There is not enough current data to create six recommendations")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "PLAN_PROFILE_INVALID", "The student profile cannot create a PSLE plan yet")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "plans.confirm:" + planID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if writePlanningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if planningReplay(w, r, tx, replay) {
		return
	}
	var lockedVersion int
	if _, err := tx.Exec(r.Context(), `SELECT id FROM education_goals WHERE id = $1::uuid FOR UPDATE`, goalID); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if err := tx.QueryRow(r.Context(), `SELECT current_version FROM decision_plans WHERE id = $1::uuid FOR UPDATE`, planID).Scan(&lockedVersion); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if input.ExpectedVersion != nil && *input.ExpectedVersion != lockedVersion {
		httpx.WriteError(w, r, http.StatusConflict, "PLAN_VERSION_CONFLICT", "The plan changed after preview; preview again before confirming")
		return
	}
	var latestProfileVersion int
	if err := tx.QueryRow(r.Context(), `SELECT profile_version FROM students WHERE id = $1::uuid FOR SHARE`, studentID).Scan(&latestProfileVersion); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	if latestProfileVersion != profile.ProfileVersion || (input.ExpectedProfileVersion != nil && *input.ExpectedProfileVersion != latestProfileVersion) {
		httpx.WriteError(w, r, http.StatusConflict, "PLAN_VERSION_CONFLICT", "The student profile changed after preview; preview again before confirming")
		return
	}
	planDTO, _, err := persistPlan(r.Context(), tx, currentFamily.ID, studentID, goalID, principal.User.ID, "confirmed", plan)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	metadata, _ := json.Marshal(map[string]any{"planId": planID, "version": planDTO.CurrentVersion})
	if err = insertDecisionEventWithRefs(r.Context(), tx, currentFamily.ID, studentID, goalID, planID, planDTO.Current.ID, "plan_confirmed", principal.User.ID, metadata); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	response := map[string]any{"data": map[string]any{"plan": planDTO, "version": planDTO.Current}}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PLANNING_SERVICE_UNAVAILABLE", "Planning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}
