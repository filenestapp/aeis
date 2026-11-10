package httpapi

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
	"github.com/jackc/pgx/v5"
)

var validWrongAnswerStates = map[string]bool{"new": true, "explained": true, "practising": true, "retest_due": true, "verified": true, "resolved": true}
var validWrongAnswerErrorTypes = map[string]bool{"concept": true, "method": true, "calculation": true, "comprehension": true, "expression": true, "careless": true, "blank": true, "to_confirm": true}

func registerWrongAnswerRoutes(r chi.Router, a *API, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/students/{studentId}/wrong-answers", a.listWrongAnswers)
	r.With(authService.RequireSession).Patch("/wrong-answers/{wrongAnswerId}", a.patchWrongAnswer)
}

func (a *API) listWrongAnswers(w http.ResponseWriter, r *http.Request) {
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
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	state := strings.TrimSpace(r.URL.Query().Get("state"))
	subject := strings.TrimSpace(r.URL.Query().Get("subject"))
	due := r.URL.Query().Get("due") == "true"
	args := []any{family.ID, studentID, state, subject, due}
	rows, err := a.db.Query(r.Context(), `
		SELECT wa.id::text,c.subject,c.grade,wa.question_version_id::text,qv.stem,
		       COALESCE(kn.node_key,''),COALESCE(kn.title,''),COALESCE(kn.description,''),COALESCE(kn.source_url,''),wa.state,wa.error_type,wa.response_json,wa.correct_answer_json,
		       wa.score::float8,wa.max_score::float8,wa.explanation,wa.source_type,wa.first_error_at,wa.last_error_at,wa.next_retest_at,
		       wa.version,wa.updated_at,(SELECT count(DISTINCT attempt_id)::int FROM wrong_answer_events wae WHERE wae.wrong_answer_id=wa.id)
		FROM wrong_answers wa
		JOIN curricula c ON c.id=wa.curriculum_id
		JOIN question_versions qv ON qv.id=wa.question_version_id
		LEFT JOIN knowledge_nodes kn ON kn.id=wa.knowledge_node_id
		WHERE wa.family_id=$1::uuid AND wa.student_id=$2::uuid
		  AND qv.publish_state<>'retired'
 AND ($3='' OR wa.state=$3)
		  AND ($4='' OR c.subject=$4)
		  AND ($5=false OR (wa.next_retest_at IS NOT NULL AND wa.next_retest_at<=now()))
		ORDER BY CASE WHEN wa.state='retest_due' THEN 0 WHEN wa.state='new' THEN 1 ELSE 2 END,wa.next_retest_at NULLS LAST,wa.updated_at DESC`, args...)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	defer rows.Close()
	items := []WrongAnswerDTO{}
	for rows.Next() {
		var item WrongAnswerDTO
		var responseRaw, correctRaw []byte
		if err := rows.Scan(&item.ID, &item.Subject, &item.Grade, &item.QuestionVersionID, &item.QuestionStem, &item.KnowledgeNodeKey, &item.KnowledgeNodeTitle, &item.KnowledgeDescription, &item.SyllabusURL, &item.State, &item.ErrorType, &responseRaw, &correctRaw, &item.Score, &item.MaxScore, &item.Explanation, &item.SourceType, &item.FirstErrorAt, &item.LastErrorAt, &item.NextRetestAt, &item.Version, &item.UpdatedAt, &item.AttemptCount); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
			return
		}
		_ = json.Unmarshal(responseRaw, &item.Response)
		_ = json.Unmarshal(correctRaw, &item.CorrectAnswer)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (a *API) patchWrongAnswer(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input wrongAnswerPatchRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil || strings.TrimSpace(input.ExpectedUpdatedAt) == "" || !validWrongAnswerStates[input.State] || input.ErrorType != "" && !validWrongAnswerErrorTypes[input.ErrorType] {
		httpx.WriteError(w, r, http.StatusBadRequest, "WRONG_ANSWER_REQUEST_INVALID", "Wrong-answer update is invalid")
		return
	}
	expected, err := time.Parse(time.RFC3339Nano, input.ExpectedUpdatedAt)
	if err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "WRONG_ANSWER_REQUEST_INVALID", "Wrong-answer version is invalid")
		return
	}
	id := chi.URLParam(r, "wrongAnswerId")
	family, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "wrong-answers.patch:" + id
	canonical, _ := json.Marshal(input)
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonical))
	if err != nil {
		httpx.WriteError(w, r, http.StatusConflict, "IDEMPOTENCY_KEY_REUSED", "The idempotency key cannot be reused")
		return
	}
	if replay != nil {
		var body any
		_ = json.Unmarshal(replay.Body, &body)
		_ = tx.Commit(r.Context())
		httpx.WriteJSON(w, replay.Status, body)
		return
	}
	var studentID, originalAttemptID string
	var updated time.Time
	var currentState string
	err = tx.QueryRow(r.Context(), `SELECT wa.student_id::text,wa.updated_at,wa.state,COALESCE((SELECT attempt_id::text FROM wrong_answer_events WHERE wrong_answer_id=wa.id ORDER BY created_at LIMIT 1),'') FROM wrong_answers wa WHERE wa.id=$1::uuid AND wa.family_id=$2::uuid FOR UPDATE`, id, family.ID).Scan(&studentID, &updated, &currentState, &originalAttemptID)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "WRONG_ANSWER_NOT_FOUND", "Wrong answer was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	if _, _, scopeErr := a.learningMembership(r.Context(), principal.User.ID, studentID, true); errors.Is(scopeErr, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "WRONG_ANSWER_NOT_FOUND", "Wrong answer was not found")
		return
	} else if errors.Is(scopeErr, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "WRONG_ANSWER_WRITE_DENIED", "You do not have permission to update this wrong answer")
		return
	} else if scopeErr != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	if !updated.Equal(expected) {
		httpx.WriteError(w, r, http.StatusConflict, "WRONG_ANSWER_VERSION_CONFLICT", "This wrong answer changed. Refresh before updating it again")
		return
	}
	if (input.State == "verified" && currentState != "verified") || (input.State == "resolved" && currentState != "verified" && currentState != "resolved") {
		httpx.WriteError(w, r, http.StatusConflict, "WRONG_ANSWER_EVIDENCE_REQUIRED", "Pass an independent retest before resolving this wrong answer")
		return
	}
	if currentState == "resolved" && input.State == "new" {
		httpx.WriteError(w, r, http.StatusConflict, "WRONG_ANSWER_STATE_INVALID", "A resolved wrong answer must be reopened through new evidence")
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE wrong_answers SET state=$2,error_type=COALESCE(NULLIF($3,''),error_type),explanation=CASE WHEN $4='' THEN explanation ELSE $4 END,version=version+1,updated_at=now(),next_retest_at=CASE WHEN $2 IN ('retest_due','practising') THEN now() ELSE next_retest_at END WHERE id=$1::uuid AND family_id=$5::uuid`, id, input.State, input.ErrorType, input.Explanation, family.ID); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	eventType := "explained"
	switch input.State {
	case "new":
		eventType = "incorrect"
	case "explained":
		eventType = "explained"
	case "practising":
		eventType = "retest_started"
	case "retest_due":
		eventType = "retest_failed"
	case "verified":
		eventType = "retest_passed"
	case "resolved":
		eventType = "resolved"
	}
	if originalAttemptID != "" {
		if _, err = tx.Exec(r.Context(), `INSERT INTO wrong_answer_events(family_id,student_id,wrong_answer_id,attempt_id,event_type) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5)`, family.ID, studentID, id, originalAttemptID, eventType); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
			return
		}
	}
	var version int
	if err := tx.QueryRow(r.Context(), `SELECT updated_at,version FROM wrong_answers WHERE id=$1::uuid`, id).Scan(&updated, &version); err != nil {
		httpx.WriteError(w, r, 503, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	response := map[string]any{"data": map[string]any{"id": id, "state": input.State, "updatedAt": updated, "version": version}}
	if err = idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "WRONG_ANSWER_SERVICE_UNAVAILABLE", "Wrong answers are temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func recordWrongAnswer(ctx context.Context, tx pgx.Tx, familyID, studentID, attemptID, questionVersionID, curriculumID, knowledgeNodeID string, response, correct []byte, score, maxScore float64, sourceType string) error {
	var id string
	if err := tx.QueryRow(ctx, `INSERT INTO wrong_answers(family_id,student_id,curriculum_id,question_version_id,knowledge_node_id,state,error_type,response_json,correct_answer_json,score,max_score,source_type,next_retest_at) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,NULLIF($5,'')::uuid,'new',CASE WHEN $6='{}'::jsonb THEN 'blank' ELSE 'to_confirm' END,$6::jsonb,$7::jsonb,$8,$9,$10,now()+interval '7 days') ON CONFLICT(student_id,question_version_id) DO UPDATE SET state=CASE WHEN wrong_answers.state='resolved' THEN 'new' ELSE wrong_answers.state END,response_json=EXCLUDED.response_json,correct_answer_json=EXCLUDED.correct_answer_json,score=EXCLUDED.score,max_score=EXCLUDED.max_score,last_error_at=now(),next_retest_at=CASE WHEN wrong_answers.state='resolved' THEN now()+interval '7 days' ELSE wrong_answers.next_retest_at END,version=wrong_answers.version+1,updated_at=now() RETURNING id::text`, familyID, studentID, curriculumID, questionVersionID, knowledgeNodeID, response, correct, score, maxScore, sourceType).Scan(&id); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `INSERT INTO wrong_answer_events(family_id,student_id,wrong_answer_id,attempt_id,score,max_score,response_json,event_type) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7::jsonb,'incorrect')`, familyID, studentID, id, attemptID, score, maxScore, response)
	return err
}

func updateWrongAnswerAfterRetest(ctx context.Context, tx pgx.Tx, familyID, studentID, nodeID, attemptID string, passed bool) error {
	event := "retest_failed"
	state := "retest_due"
	if passed {
		event = "retest_passed"
		state = "verified"
	}
	var wrongAnswerID string
	err := tx.QueryRow(ctx, `SELECT id::text FROM wrong_answers WHERE family_id=$1::uuid AND student_id=$2::uuid AND knowledge_node_id=$3::uuid AND question_version_id<>(SELECT question_version_id FROM learning_attempts WHERE id=$4::uuid) AND state <> 'resolved' ORDER BY CASE state WHEN 'retest_due' THEN 0 WHEN 'practising' THEN 1 ELSE 2 END, updated_at DESC LIMIT 1 FOR UPDATE`, familyID, studentID, nodeID, attemptID).Scan(&wrongAnswerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `UPDATE wrong_answers SET state=$1,next_retest_at=CASE WHEN $1='verified' THEN NULL ELSE now()+interval '7 days' END,version=version+1,updated_at=now() WHERE id=$2::uuid`, state, wrongAnswerID); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO wrong_answer_events(family_id,student_id,wrong_answer_id,attempt_id,event_type) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5)`, familyID, studentID, wrongAnswerID, attemptID, event)
	return err
}
