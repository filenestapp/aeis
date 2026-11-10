package student

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
)

const maxStudentsPerFamily = 6

var errFamilyAccessDenied = errors.New("family access denied")

type createRequest struct {
	DisplayName string `json:"displayName"`
	Consent     struct {
		Accepted      bool   `json:"accepted"`
		PolicyVersion string `json:"policyVersion"`
	} `json:"consent"`
}

type patchRequest struct {
	ExpectedVersion    int          `json:"expectedVersion"`
	DisplayName        *string      `json:"displayName,omitempty"`
	OnboardingStep     int          `json:"onboardingStep"`
	CompleteOnboarding bool         `json:"completeOnboarding,omitempty"`
	Fields             []fieldInput `json:"fields"`
}

type selectRequest struct {
	StudentID string `json:"studentId"`
}

func (s *Service) RegisterRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/students", s.handleList)
	r.With(authService.RequireSession).Post("/students", s.handleCreate)
	r.With(authService.RequireSession).Put("/students/current", s.handleSelectCurrent)
	r.With(authService.RequireSession).Get("/students/{studentId}", s.handleGet)
	r.With(authService.RequireSession).Patch("/students/{studentId}/profile", s.handlePatchProfile)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, destination any) error {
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

func writeIdempotencyError(w http.ResponseWriter, r *http.Request, err error) bool {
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

func writeReplay(w http.ResponseWriter, r *http.Request, tx pgx.Tx, replay *idempotency.Replay) bool {
	if replay == nil {
		return false
	}
	var payload any
	if json.Unmarshal(replay.Body, &payload) != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return true
	}
	httpx.WriteJSON(w, replay.Status, payload)
	return true
}

func lockFamilyMembership(r *http.Request, tx pgx.Tx, familyID, userID string, requireOwner, lockFamily bool) error {
	lockClause := "FOR SHARE OF f, fm"
	if lockFamily {
		lockClause = "FOR UPDATE OF f FOR SHARE OF fm"
	}
	var role string
	err := tx.QueryRow(r.Context(), `
		SELECT fm.role
		FROM family_memberships fm
		JOIN families f ON f.id = fm.family_id
		WHERE fm.family_id = $1::uuid AND fm.user_id = $2::uuid
		  AND fm.status = 'active' AND f.status = 'active'
		`+lockClause, familyID, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && requireOwner && role != "family_owner" {
		return errFamilyAccessDenied
	}
	return err
}

func (s *Service) handleList(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	result, err := s.list(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": result})
}

func (s *Service) handleGet(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	student, err := s.get(r.Context(), principal.User.ID, chi.URLParam(r, "studentId"))
	if isNotFound(err) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": student})
}

func (s *Service) handleCreate(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input createRequest
	if err := decodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "STUDENT_REQUEST_INVALID", "Student profile request is invalid")
		return
	}
	displayName, err := normalizeDisplayName(input.DisplayName)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "STUDENT_DISPLAY_NAME_INVALID", "Enter a student display name")
		return
	}
	if !input.Consent.Accepted || input.Consent.PolicyVersion != profileConsentPolicyVersion {
		httpx.WriteError(w, r, http.StatusBadRequest, "STUDENT_PROFILE_CONSENT_REQUIRED", "Current student profile consent is required")
		return
	}
	currentFamily, err := s.currentFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if currentFamily.Role != "family_owner" {
		httpx.WriteError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can create a student profile")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, "students.create", key, idempotency.RequestHash(canonicalRequest))
	if writeIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if writeReplay(w, r, tx, replay) {
		return
	}
	if err = lockFamilyMembership(r, tx, currentFamily.ID, principal.User.ID, true, true); errors.Is(err, errFamilyAccessDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can create a student profile")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	var studentCount int
	err = tx.QueryRow(r.Context(), `
		SELECT count(*)
		FROM students
		WHERE family_id = $1::uuid AND status <> 'deleted'`, currentFamily.ID).Scan(&studentCount)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if studentCount >= maxStudentsPerFamily {
		httpx.WriteError(w, r, http.StatusConflict, "STUDENT_LIMIT_REACHED", "This family has reached the student profile limit")
		return
	}

	var studentID string
	err = tx.QueryRow(r.Context(), `
		INSERT INTO students(family_id, display_name, created_by_user_id, created_at, updated_at)
		VALUES ($1::uuid, $2, $3::uuid, $4, $4)
		RETURNING id::text`, currentFamily.ID, displayName, principal.User.ID, s.now().UTC(),
	).Scan(&studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	displayNameJSON, _ := json.Marshal(displayName)
	_, err = tx.Exec(r.Context(), `
		INSERT INTO student_profile_fields(
			student_id, field_key, field_version, value_json, value_status, source_type,
			source_user_id, visibility, confidence_status, confirmed_at)
		VALUES ($1::uuid, 'display_name', 1, $2::jsonb, 'known', 'user_provided',
			$3::uuid, 'family', 'confirmed', $4)`, studentID, displayNameJSON, principal.User.ID, s.now().UTC())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	_, err = tx.Exec(r.Context(), `
		INSERT INTO consents(family_id, student_id, purpose, policy_version, status, decided_by_user_id, granted_at)
		VALUES ($1::uuid, $2::uuid, 'student_profile_service', $3, 'granted', $4::uuid, $5)`,
		currentFamily.ID, studentID, profileConsentPolicyVersion, principal.User.ID, s.now().UTC())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	_, err = tx.Exec(r.Context(), `
		INSERT INTO user_family_preferences(user_id, family_id, current_student_id, onboarding_resume_student_id, updated_at)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $3::uuid, $4)
		ON CONFLICT (user_id, family_id) DO UPDATE SET
			current_student_id = EXCLUDED.current_student_id,
			onboarding_resume_student_id = EXCLUDED.onboarding_resume_student_id,
			updated_at = EXCLUDED.updated_at`, principal.User.ID, currentFamily.ID, studentID, s.now().UTC())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome)
		VALUES ($1::uuid, $2::uuid, 'student.create', 'student', $3, $4, 'succeeded')`,
		principal.User.ID, currentFamily.ID, studentID, middleware.GetReqID(r.Context())); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	student, err := readStudent(r.Context(), tx, currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	response := map[string]any{"data": student}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, "students.create", key, http.StatusCreated, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, response)
}

func (s *Service) handlePatchProfile(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	var input patchRequest
	if err := decodeJSON(w, r, &input); err != nil || input.ExpectedVersion < 1 || input.OnboardingStep < 1 || input.OnboardingStep > 5 || len(input.Fields) > 8 {
		httpx.WriteError(w, r, http.StatusBadRequest, "STUDENT_PROFILE_REQUEST_INVALID", "Student profile update is invalid")
		return
	}
	if input.DisplayName != nil {
		normalized, err := normalizeDisplayName(*input.DisplayName)
		if err != nil {
			httpx.WriteError(w, r, http.StatusBadRequest, "STUDENT_DISPLAY_NAME_INVALID", "Enter a student display name")
			return
		}
		input.DisplayName = &normalized
	}
	seenFields := map[string]bool{}
	for index, field := range input.Fields {
		validated, err := validateField(field)
		if err != nil || seenFields[validated.Key] {
			httpx.WriteError(w, r, http.StatusBadRequest, "STUDENT_PROFILE_FIELD_INVALID", "One or more student profile fields are invalid")
			return
		}
		seenFields[validated.Key] = true
		input.Fields[index] = validated
	}
	currentFamily, err := s.currentFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if currentFamily.Role != "family_owner" {
		httpx.WriteError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can update this student profile")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	scope := "students.profile.patch:" + studentID
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if writeIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if writeReplay(w, r, tx, replay) {
		return
	}
	if err = lockFamilyMembership(r, tx, currentFamily.ID, principal.User.ID, true, false); errors.Is(err, errFamilyAccessDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "FAMILY_OWNER_REQUIRED", "Only the family owner can update this student profile")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	var storedVersion int
	err = tx.QueryRow(r.Context(), `
		SELECT profile_version
		FROM students
		WHERE id = $1::uuid AND family_id = $2::uuid AND status <> 'deleted'
		FOR UPDATE`, studentID, currentFamily.ID).Scan(&storedVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if storedVersion != input.ExpectedVersion {
		httpx.WriteError(w, r, http.StatusConflict, "STUDENT_PROFILE_VERSION_CONFLICT", "The student profile changed. Reload before saving again")
		return
	}

	newDisplayName := ""
	if input.DisplayName != nil {
		newDisplayName = *input.DisplayName
		value, _ := json.Marshal(newDisplayName)
		if err = appendField(r, tx, principal.User.ID, studentID, fieldInput{Key: "display_name", Status: "known", Value: value}); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
			return
		}
	}
	var stageValue *string
	stagePatched := false
	for _, field := range input.Fields {
		if err = appendField(r, tx, principal.User.ID, studentID, field); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
			return
		}
		if field.Key == "stage" {
			stagePatched = true
			if field.Status == "known" {
				var stage string
				_ = json.Unmarshal(field.Value, &stage)
				stageValue = &stage
			}
		}
	}
	_, err = tx.Exec(r.Context(), `
		UPDATE students SET
			display_name = CASE WHEN $3 = '' THEN display_name ELSE $3 END,
			current_stage = CASE WHEN $4 THEN $5 ELSE current_stage END,
			onboarding_step = GREATEST(onboarding_step, $6),
			profile_version = profile_version + 1,
			updated_at = $7
		WHERE id = $1::uuid AND family_id = $2::uuid`, studentID, currentFamily.ID, newDisplayName,
		stagePatched, stageValue, input.OnboardingStep, s.now().UTC())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	student, err := readStudent(r.Context(), tx, currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if input.CompleteOnboarding {
		if !canComplete(student) {
			httpx.WriteError(w, r, http.StatusUnprocessableEntity, "STUDENT_PROFILE_INCOMPLETE", "Complete the required profile groups before finishing onboarding")
			return
		}
		_, err = tx.Exec(r.Context(), `
			UPDATE students
			SET onboarding_status = 'completed', onboarding_step = 5,
			    completed_at = COALESCE(completed_at, $3), updated_at = $3
			WHERE id = $1::uuid AND family_id = $2::uuid`, studentID, currentFamily.ID, s.now().UTC())
		if err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
			return
		}
	}
	_, err = tx.Exec(r.Context(), `
		INSERT INTO user_family_preferences(user_id, family_id, current_student_id, onboarding_resume_student_id, updated_at)
		VALUES ($1::uuid, $2::uuid, $3::uuid, CASE WHEN $4 THEN NULL ELSE $3::uuid END, $5)
		ON CONFLICT (user_id, family_id) DO UPDATE SET
			current_student_id = EXCLUDED.current_student_id,
			onboarding_resume_student_id = EXCLUDED.onboarding_resume_student_id,
			updated_at = EXCLUDED.updated_at`, principal.User.ID, currentFamily.ID, studentID, input.CompleteOnboarding, s.now().UTC())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO audit_events(actor_user_id, family_id, action, resource_type, resource_id, request_id, outcome, metadata_json)
		VALUES ($1::uuid, $2::uuid, 'student.profile_update', 'student', $3, $4, 'succeeded',
		        jsonb_build_object('field_count', $5::int, 'onboarding_step', $6::int, 'completed', $7::boolean))`,
		principal.User.ID, currentFamily.ID, studentID, middleware.GetReqID(r.Context()), len(input.Fields), input.OnboardingStep, input.CompleteOnboarding); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	student, err = readStudent(r.Context(), tx, currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	response := map[string]any{"data": student}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func appendField(r *http.Request, tx pgx.Tx, userID, studentID string, field fieldInput) error {
	var previousID *int64
	var previousVersion int
	err := tx.QueryRow(r.Context(), `
		SELECT id, field_version
		FROM student_profile_fields
		WHERE student_id = $1::uuid AND field_key = $2
		ORDER BY field_version DESC
		LIMIT 1`, studentID, field.Key).Scan(&previousID, &previousVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		previousID = nil
		previousVersion = 0
	} else if err != nil {
		return err
	}
	var value any
	if field.Status == "known" {
		value = field.Value
	}
	_, err = tx.Exec(r.Context(), `
		INSERT INTO student_profile_fields(
			student_id, field_key, field_version, value_json, value_status, source_type,
			source_user_id, visibility, confidence_status, confirmed_at, supersedes_field_id)
		VALUES ($1::uuid, $2, $3, $4::jsonb, $5, 'user_provided',
			$6::uuid, 'family', 'confirmed', now(), $7)`,
		studentID, field.Key, previousVersion+1, value, field.Status, userID, previousID)
	return err
}

func (s *Service) handleSelectCurrent(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input selectRequest
	if err := decodeJSON(w, r, &input); err != nil || strings.TrimSpace(input.StudentID) == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "STUDENT_SELECTION_INVALID", "Select a valid student profile")
		return
	}
	currentFamily, err := s.currentFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, "students.select_current", key, idempotency.RequestHash(canonicalRequest))
	if writeIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if writeReplay(w, r, tx, replay) {
		return
	}
	if err = lockFamilyMembership(r, tx, currentFamily.ID, principal.User.ID, false, false); errors.Is(err, errFamilyAccessDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "FAMILY_ACCESS_DENIED", "This family is no longer available")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	var membershipRole string
	var membershipScope []byte
	if err = tx.QueryRow(r.Context(), `SELECT role, scope_json FROM family_memberships WHERE family_id = $1::uuid AND user_id = $2::uuid AND status = 'active'`, currentFamily.ID, principal.User.ID).Scan(&membershipRole, &membershipScope); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	if !family.ScopeAllowsStudent(membershipRole, membershipScope, strings.TrimSpace(input.StudentID)) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	student, err := readStudent(r.Context(), tx, currentFamily.ID, strings.TrimSpace(input.StudentID))
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	_, err = tx.Exec(r.Context(), `
		INSERT INTO user_family_preferences(user_id, family_id, current_student_id, updated_at)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4)
		ON CONFLICT (user_id, family_id) DO UPDATE SET current_student_id = EXCLUDED.current_student_id, updated_at = EXCLUDED.updated_at`,
		principal.User.ID, currentFamily.ID, student.ID, s.now().UTC())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	response := map[string]any{"data": student}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, "students.select_current", key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "STUDENT_SERVICE_UNAVAILABLE", "Student profiles are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}
