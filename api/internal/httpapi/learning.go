package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/platform/httpx"
	"github.com/example/sg-school-db/api/internal/platform/idempotency"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

const learningRuleVersion = "learning-2026.3"

type LearningQuestionDTO struct {
	ID               string  `json:"id"`
	Position         int     `json:"position"`
	ItemType         string  `json:"itemType"`
	Stem             string  `json:"stem"`
	Options          []any   `json:"options"`
	MaxScore         float64 `json:"maxScore"`
	EstimatedMinutes int     `json:"estimatedMinutes"`
	Difficulty       string  `json:"difficulty"`
	NodeKey          string  `json:"nodeKey,omitempty"`
	NodeTitle        string  `json:"nodeTitle,omitempty"`
}

type LearningAttemptDTO struct {
	ID          string              `json:"id"`
	Position    int                 `json:"position"`
	Status      string              `json:"status"`
	Response    map[string]any      `json:"response,omitempty"`
	Question    LearningQuestionDTO `json:"question"`
	UpdatedAt   time.Time           `json:"updatedAt"`
	SubmittedAt *time.Time          `json:"submittedAt,omitempty"`
}

type LearningSessionDTO struct {
	ID               string               `json:"id"`
	StudentID        string               `json:"studentId"`
	GoalID           *string              `json:"goalId,omitempty"`
	BottleneckID     *string              `json:"bottleneckId,omitempty"`
	TaskID           *string              `json:"taskId,omitempty"`
	AssessmentFormID *string              `json:"assessmentFormId,omitempty"`
	CurriculumID     string               `json:"curriculumId"`
	SessionType      string               `json:"sessionType"`
	Subject          string               `json:"subject"`
	Purpose          string               `json:"purpose"`
	Status           string               `json:"status"`
	PlannedMinutes   int                  `json:"plannedMinutes"`
	CurrentPosition  int                  `json:"currentPosition"`
	StartedAt        *time.Time           `json:"startedAt,omitempty"`
	SubmittedAt      *time.Time           `json:"submittedAt,omitempty"`
	CompletedAt      *time.Time           `json:"completedAt,omitempty"`
	CreatedAt        time.Time            `json:"createdAt"`
	UpdatedAt        time.Time            `json:"updatedAt"`
	Attempts         []LearningAttemptDTO `json:"attempts"`
}

type AssessmentFormDTO struct {
	ID              string  `json:"id"`
	Subject         string  `json:"subject"`
	Grade           string  `json:"grade"`
	FormKind        string  `json:"formKind"`
	Title           string  `json:"title"`
	Mode            string  `json:"mode"`
	Version         int     `json:"version"`
	QuestionCount   int     `json:"questionCount"`
	TotalMarks      float64 `json:"totalMarks"`
	DurationMinutes int     `json:"durationMinutes"`
	ContentHash     string  `json:"contentHash"`
}

type LearningSessionSummaryDTO struct {
	ID          string    `json:"id"`
	SessionType string    `json:"sessionType"`
	Subject     string    `json:"subject"`
	Status      string    `json:"status"`
	Purpose     string    `json:"purpose"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type LearningFeedbackCriterionDTO struct {
	ID        string  `json:"id"`
	Criterion string  `json:"criterion"`
	Score     float64 `json:"score"`
	MaxScore  float64 `json:"maxScore"`
	Status    string  `json:"status"`
	Evidence  string  `json:"evidence"`
}

type LearningFeedbackItemDTO struct {
	AttemptID       string                         `json:"attemptId"`
	Position        int                            `json:"position"`
	QuestionStem    string                         `json:"questionStem"`
	NodeKey         string                         `json:"nodeKey,omitempty"`
	NodeTitle       string                         `json:"nodeTitle,omitempty"`
	Response        map[string]any                 `json:"response"`
	Score           float64                        `json:"score"`
	MaxScore        float64                        `json:"maxScore"`
	Method          string                         `json:"method"`
	Status          string                         `json:"status"`
	Confidence      float64                        `json:"confidence"`
	MasteryEligible bool                           `json:"masteryEligible"`
	ReviewRequired  bool                           `json:"reviewRequired"`
	Feedback        string                         `json:"feedback,omitempty"`
	Criteria        []LearningFeedbackCriterionDTO `json:"criteria,omitempty"`
	ReviewID        string                         `json:"reviewId,omitempty"`
	ReviewStatus    string                         `json:"reviewStatus,omitempty"`
	ReviewReason    string                         `json:"reviewReason,omitempty"`
}

type LearningFeedbackDTO struct {
	SessionID string                    `json:"sessionId"`
	StudentID string                    `json:"studentId"`
	Status    string                    `json:"status"`
	Subject   string                    `json:"subject"`
	Purpose   string                    `json:"purpose"`
	Items     []LearningFeedbackItemDTO `json:"items"`
}

type WrongAnswerDTO struct {
	KnowledgeDescription string         `json:"knowledgeDescription,omitempty"`
	SyllabusURL          string         `json:"syllabusUrl,omitempty"`
	ID                   string         `json:"id"`
	Subject              string         `json:"subject"`
	Grade                string         `json:"grade"`
	QuestionVersionID    string         `json:"questionVersionId"`
	QuestionStem         string         `json:"questionStem"`
	KnowledgeNodeKey     string         `json:"knowledgeNodeKey,omitempty"`
	KnowledgeNodeTitle   string         `json:"knowledgeNodeTitle,omitempty"`
	State                string         `json:"state"`
	ErrorType            string         `json:"errorType"`
	Response             map[string]any `json:"response"`
	CorrectAnswer        map[string]any `json:"correctAnswer"`
	Score                float64        `json:"score"`
	MaxScore             float64        `json:"maxScore"`
	Explanation          string         `json:"explanation"`
	SourceType           string         `json:"sourceType"`
	FirstErrorAt         time.Time      `json:"firstErrorAt"`
	LastErrorAt          time.Time      `json:"lastErrorAt"`
	NextRetestAt         *time.Time     `json:"nextRetestAt,omitempty"`
	AttemptCount         int            `json:"attemptCount"`
	Version              int            `json:"version"`
	UpdatedAt            time.Time      `json:"updatedAt"`
}

type wrongAnswerPatchRequest struct {
	ExpectedUpdatedAt string `json:"expectedUpdatedAt"`
	State             string `json:"state"`
	ErrorType         string `json:"errorType,omitempty"`
	Explanation       string `json:"explanation,omitempty"`
}

type LearningHomeDTO struct {
	StudyPlan           *StudyPlanDTO                      `json:"studyPlan,omitempty"`
	Sessions            []LearningSessionSummaryDTO        `json:"sessions"`
	RecommendedTask     *TaskDTO                           `json:"recommendedTask,omitempty"`
	RecommendedPractice *LearningPracticeRecommendationDTO `json:"recommendedPractice,omitempty"`
	Mastery             []MasterySnapshotDTO               `json:"mastery"`
	ReviewDueCount      int                                `json:"reviewDueCount"`
	AvailableSubjects   []map[string]any                   `json:"availableSubjects"`
	Assessments         []AssessmentFormDTO                `json:"assessments"`
	Analytics           *LearningAnalyticsDTO              `json:"analytics,omitempty"`
}

type LearningAnalyticsDTO struct {
	WindowDays int                              `json:"windowDays"`
	From       time.Time                        `json:"from"`
	To         time.Time                        `json:"to"`
	Summary    LearningAnalyticsSummaryDTO      `json:"summary"`
	Trend      []LearningAnalyticsTrendPointDTO `json:"trend"`
	Reviews    []LearningReviewAnalyticsDTO     `json:"reviews"`
	History    []LearningReviewHistoryDTO       `json:"history"`
}

type LearningAnalyticsSummaryDTO struct {
	CompletedSessions int      `json:"completedSessions"`
	AnsweredQuestions int      `json:"answeredQuestions"`
	ConfirmedAttempts int      `json:"confirmedAttempts"`
	Score             float64  `json:"score"`
	MaxScore          float64  `json:"maxScore"`
	Ratio             *float64 `json:"ratio,omitempty"`
	ActiveDays        int      `json:"activeDays"`
	PlannedMinutes    int      `json:"plannedMinutes"`
	DueReviews        int      `json:"dueReviews"`
	ScheduledReviews  int      `json:"scheduledReviews"`
	StartedReviews    int      `json:"startedReviews"`
	CompletedReviews  int      `json:"completedReviews"`
	CompletedOnTime   int      `json:"completedOnTime"`
}

type LearningAnalyticsTrendPointDTO struct {
	Date      string  `json:"date"`
	Sessions  int     `json:"sessions"`
	Answered  int     `json:"answered"`
	Confirmed int     `json:"confirmed"`
	Score     float64 `json:"score"`
	MaxScore  float64 `json:"maxScore"`
}

type LearningReviewAnalyticsDTO struct {
	NodeKey     string    `json:"nodeKey"`
	NodeTitle   string    `json:"nodeTitle"`
	State       string    `json:"state"`
	Status      string    `json:"status"`
	Priority    int       `json:"priority"`
	Reason      string    `json:"reason"`
	DueAt       time.Time `json:"dueAt"`
	DaysOverdue int       `json:"daysOverdue"`
}

type LearningReviewHistoryDTO struct {
	NodeKey     string    `json:"nodeKey"`
	NodeTitle   string    `json:"nodeTitle"`
	DueAt       time.Time `json:"dueAt"`
	CompletedAt time.Time `json:"completedAt"`
	DaysOverdue int       `json:"daysOverdue"`
}

type MasterySnapshotDTO struct {
	SourceURL       string     `json:"sourceUrl,omitempty"`
	Subject         string     `json:"subject"`
	SyllabusVersion string     `json:"syllabusVersion"`
	Description     string     `json:"description"`
	NodeKey         string     `json:"nodeKey"`
	NodeTitle       string     `json:"nodeTitle"`
	State           string     `json:"state"`
	AttemptCount    int        `json:"attemptCount"`
	ConfirmedCount  int        `json:"confirmedCount"`
	Score           float64    `json:"score"`
	MaxScore        float64    `json:"maxScore"`
	Ratio           *float64   `json:"ratio,omitempty"`
	Confidence      *float64   `json:"confidence,omitempty"`
	LastObservedAt  *time.Time `json:"lastObservedAt,omitempty"`
	NextReviewAt    *time.Time `json:"nextReviewAt,omitempty"`
}

type LearningPracticeRecommendationDTO struct {
	Subject   string     `json:"subject"`
	NodeKey   string     `json:"nodeKey"`
	NodeTitle string     `json:"nodeTitle"`
	State     string     `json:"state"`
	Reason    string     `json:"reason"`
	DueAt     *time.Time `json:"dueAt,omitempty"`
}

type learningCreateSessionRequest struct {
	Subject          string `json:"subject"`
	SessionType      string `json:"sessionType"`
	TaskID           string `json:"taskId,omitempty"`
	FormID           string `json:"formId,omitempty"`
	KnowledgeNodeKey string `json:"knowledgeNodeKey,omitempty"`
	Limit            int    `json:"limit,omitempty"`
}

type learningSaveAttemptRequest struct {
	Response map[string]any `json:"response"`
}

type rubricProposalCriterion struct {
	ID        string  `json:"id"`
	Criterion string  `json:"criterion"`
	Score     float64 `json:"score"`
	MaxScore  float64 `json:"maxScore"`
	Status    string  `json:"status"`
	Evidence  string  `json:"evidence"`
}

type rubricProposal struct {
	Source          string                    `json:"source"`
	RubricVersion   string                    `json:"rubricVersion,omitempty"`
	Score           float64                   `json:"score"`
	MaxScore        float64                   `json:"maxScore"`
	Criteria        []rubricProposalCriterion `json:"criteria"`
	Feedback        string                    `json:"feedback"`
	Confidence      float64                   `json:"confidence"`
	MasteryEligible bool                      `json:"masteryEligible"`
	ReviewRequired  bool                      `json:"reviewRequired"`
}

// rubricEvaluator may provide a model-assisted proposal, but the learning
// pipeline still treats every rubric proposal as pending human confirmation.
type rubricEvaluator interface {
	Evaluate(context.Context, []byte, []byte, float64, string) (rubricProposal, error)
}

func rubricProviderModelName(evaluator rubricEvaluator) string {
	if model, ok := evaluator.(*modelRubricEvaluator); ok {
		return model.model
	}
	return ""
}

func rubricProviderErrorCode(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "timeout"
	}
	message := strings.ToLower(err.Error())
	switch {
	case strings.Contains(message, "returned status"):
		return "upstream_http_error"
	case strings.Contains(message, "decode") || strings.Contains(message, "json") || strings.Contains(message, "empty content"):
		return "invalid_response"
	case strings.Contains(message, "too large"):
		return "response_too_large"
	default:
		return "provider_unavailable"
	}
}

type learningQueryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func (a *API) registerLearningRoutes(r chi.Router, authService *auth.Service) {
	r.With(authService.RequireSession).Get("/students/{studentId}/learning/photos", a.photoGrading)
	r.With(authService.RequireSession).Post("/students/{studentId}/learning/photos", a.photoGrading)
	r.With(authService.RequireSession).Get("/students/{studentId}/learning", a.getLearningHome)
	r.With(authService.RequireSession).Get("/students/{studentId}/learning/analytics", a.getLearningAnalytics)
	r.With(authService.RequireSession).Get("/students/{studentId}/assessments", a.listAssessmentForms)
	r.With(authService.RequireSession).Post("/students/{studentId}/learning/sessions", a.createLearningSession)
	r.With(authService.RequireSession).Get("/learning/sessions/{sessionId}", a.getLearningSession)
	r.With(authService.RequireSession).Get("/learning/sessions/{sessionId}/feedback", a.getLearningSessionFeedback)
	r.With(authService.RequireSession).Patch("/learning/attempts/{attemptId}", a.saveLearningAttempt)
	r.With(authService.RequireSession).Post("/learning/sessions/{sessionId}/submit", a.submitLearningSession)
}

func learningDecodeJSON(w http.ResponseWriter, r *http.Request, destination any) error {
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

func learningIdempotencyError(w http.ResponseWriter, r *http.Request, err error) bool {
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

func learningReplay(w http.ResponseWriter, r *http.Request, tx pgx.Tx, replay *idempotency.Replay) bool {
	if replay == nil {
		return false
	}
	var payload any
	if json.Unmarshal(replay.Body, &payload) != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return true
	}
	httpx.WriteJSON(w, replay.Status, payload)
	return true
}

func (a *API) learningMembership(ctx context.Context, userID, studentID string, write bool) (family.FamilyDTO, string, error) {
	currentFamily, err := a.planningFamily(ctx, userID)
	if err != nil {
		return family.FamilyDTO{}, "", err
	}
	var role string
	var scopeJSON []byte
	err = a.db.QueryRow(ctx, `
		SELECT fm.role, fm.scope_json FROM family_memberships fm
		JOIN students s ON s.family_id = fm.family_id
		JOIN families f ON f.id = fm.family_id
		WHERE fm.user_id = $1::uuid AND fm.family_id = $2::uuid AND fm.status = 'active'
		  AND f.status = 'active' AND s.id = $3::uuid AND s.status <> 'deleted'`, userID, currentFamily.ID, studentID).Scan(&role, &scopeJSON)
	if errors.Is(err, pgx.ErrNoRows) {
		return family.FamilyDTO{}, "", errPlanningNotFound
	}
	if err != nil {
		return family.FamilyDTO{}, "", err
	}
	if !family.ScopeAllowsStudent(role, scopeJSON, studentID) {
		return family.FamilyDTO{}, "", errPlanningNotFound
	}
	if write && role != "family_owner" && role != "guardian" && role != "student" {
		return family.FamilyDTO{}, "", errPlanningDenied
	}
	return currentFamily, role, nil
}

func masteryState(attempts int, ratio float64) (string, time.Duration) {
	switch {
	case attempts == 0:
		return "unseen", 0
	case attempts >= 2 && ratio >= 0.8:
		return "secure", 14 * 24 * time.Hour
	case ratio < 0.5:
		return "needs_review", 24 * time.Hour
	default:
		return "developing", 3 * 24 * time.Hour
	}
}

func refreshMasterySnapshot(ctx context.Context, tx pgx.Tx, familyID, studentID, curriculumID, nodeID string) error {
	var attempts, confirmed int
	var score, maxScore float64
	var confidence *float64
	var observedAt *time.Time
	if err := tx.QueryRow(ctx, `
		SELECT count(*)::int, count(*) FILTER (WHERE me.status = 'confirmed')::int,
		       COALESCE(sum(me.score) FILTER (WHERE me.status = 'confirmed'), 0)::float8,
		       COALESCE(sum(me.max_score) FILTER (WHERE me.status = 'confirmed'), 0)::float8,
		       avg(me.confidence) FILTER (WHERE me.status = 'confirmed'),
		       max(me.observed_at) FILTER (WHERE me.status = 'confirmed')
		FROM (SELECT * FROM (`+recentMasteryEvidenceSQL+`) latest ORDER BY observed_at DESC LIMIT 10) me`, familyID, studentID, curriculumID, nodeID).
		Scan(&attempts, &confirmed, &score, &maxScore, &confidence, &observedAt); err != nil {
		return err
	}
	ratio := 0.0
	if maxScore > 0 {
		ratio = score / maxScore
	}
	state, reviewAfter := masteryState(confirmed, ratio)
	nextReview := time.Now().UTC().Add(reviewAfter)
	if reviewAfter == 0 {
		nextReview = time.Now().UTC()
	}
	var snapshotID string
	if err := tx.QueryRow(ctx, `
		INSERT INTO mastery_snapshots(family_id, student_id, curriculum_id, knowledge_node_id, state, attempt_count, confirmed_count, score, max_score, ratio, confidence, last_observed_at, next_review_at)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8, $9, $10, $11, $12, $13)
		ON CONFLICT (student_id, curriculum_id, knowledge_node_id) DO UPDATE SET
			state = EXCLUDED.state, attempt_count = EXCLUDED.attempt_count, confirmed_count = EXCLUDED.confirmed_count,
			score = EXCLUDED.score, max_score = EXCLUDED.max_score, ratio = EXCLUDED.ratio, confidence = EXCLUDED.confidence,
			last_observed_at = EXCLUDED.last_observed_at, next_review_at = EXCLUDED.next_review_at, updated_at = now()
		RETURNING id::text`, familyID, studentID, curriculumID, nodeID, state, attempts, confirmed, score, maxScore, ratio, confidence, observedAt, nextReview).Scan(&snapshotID); err != nil {
		return err
	}
	status := "due"
	priority := 60
	if state == "secure" {
		status = "queued"
		priority = 25
	} else if state == "needs_review" {
		priority = 95
	}
	reason := "Keep checking this skill with a short targeted set."
	if state == "needs_review" {
		reason = "A recent result is below the working mastery threshold."
	} else if state == "secure" {
		reason = "A spaced check will protect this skill before the next pathway decision."
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO review_schedule(family_id, student_id, curriculum_id, knowledge_node_id, snapshot_id, status, priority, reason, due_at)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8, $9)
		ON CONFLICT (snapshot_id) DO UPDATE SET status = EXCLUDED.status, priority = EXCLUDED.priority,
			reason = EXCLUDED.reason, due_at = EXCLUDED.due_at, completed_at = NULL, updated_at = now()`,
		familyID, studentID, curriculumID, nodeID, snapshotID, status, priority, reason, nextReview)
	return err
}

func readMasterySnapshots(ctx context.Context, queryer learningQueryer, familyID, studentID string) ([]MasterySnapshotDTO, error) {
	rows, err := queryer.Query(ctx, `SELECT c.id::text,kn.id::text,c.subject,c.syllabus_version,kn.node_key,kn.title,kn.description,kn.source_url
 FROM knowledge_nodes kn JOIN curricula c ON c.id=kn.curriculum_id
 JOIN students s ON s.current_stage=c.stage AND s.id=$1::uuid AND s.family_id=$2::uuid
 WHERE c.status='published' AND kn.node_type='skill'
 ORDER BY c.subject,kn.node_key`, studentID, familyID)
	if err != nil {
		return nil, err
	}
	type skill struct {
		curriculumID, nodeID string
		snapshot             MasterySnapshotDTO
	}
	skills := []skill{}
	for rows.Next() {
		var item skill
		if err := rows.Scan(&item.curriculumID, &item.nodeID, &item.snapshot.Subject, &item.snapshot.SyllabusVersion, &item.snapshot.NodeKey, &item.snapshot.NodeTitle, &item.snapshot.Description, &item.snapshot.SourceURL); err != nil {
			rows.Close()
			return nil, err
		}
		skills = append(skills, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	snapshots := []MasterySnapshotDTO{}
	for _, skill := range skills {
		item := skill.snapshot
		err := queryer.QueryRow(ctx, `SELECT count(*)::int,COALESCE(sum(score),0)::float8,COALESCE(sum(max_score),0)::float8,avg(confidence)::float8,max(observed_at)
   FROM (SELECT * FROM (`+recentMasteryEvidenceSQL+`) latest ORDER BY observed_at DESC LIMIT 10) evidence`, familyID, studentID, skill.curriculumID, skill.nodeID).Scan(&item.ConfirmedCount, &item.Score, &item.MaxScore, &item.Confidence, &item.LastObservedAt)
		if err != nil {
			return nil, err
		}
		item.AttemptCount = item.ConfirmedCount
		ratio := 0.0
		if item.MaxScore > 0 {
			ratio = item.Score / item.MaxScore
			item.Ratio = &ratio
		}
		state, interval := masteryState(item.ConfirmedCount, ratio)
		item.State = state
		if item.LastObservedAt != nil {
			next := item.LastObservedAt.Add(interval)
			item.NextReviewAt = &next
		}
		snapshots = append(snapshots, item)
	}
	return snapshots, nil
}

const defaultLearningAnalyticsDays = 30

func readLearningAnalytics(ctx context.Context, queryer learningQueryer, familyID, studentID string, days int) (LearningAnalyticsDTO, error) {
	days = boundedInt(strconv.Itoa(days), defaultLearningAnalyticsDays, 7, 90)
	to := time.Now().UTC()
	from := to.Add(-time.Duration(days-1) * 24 * time.Hour)
	analytics := LearningAnalyticsDTO{
		WindowDays: days,
		From:       from,
		To:         to,
		Trend:      []LearningAnalyticsTrendPointDTO{},
		Reviews:    []LearningReviewAnalyticsDTO{},
		History:    []LearningReviewHistoryDTO{},
	}
	trendRows, err := queryer.Query(ctx, `
		WITH session_rollup AS (
			SELECT ls.id,
			       to_char(COALESCE(ls.completed_at, ls.updated_at) AT TIME ZONE 'Asia/Singapore', 'YYYY-MM-DD') AS day,
			       ls.planned_minutes
			FROM learning_sessions ls
			WHERE ls.family_id = $1::uuid AND ls.student_id = $2::uuid
			  AND ls.status = 'graded'
			  AND COALESCE(ls.completed_at, ls.updated_at) >= $3::timestamptz
		), attempt_rollup AS (
			SELECT la.session_id,
			       count(*) FILTER (WHERE la.response_json IS NOT NULL)::int AS answered,
			       count(*) FILTER (WHERE gr.mastery_eligible = true)::int AS confirmed,
			       COALESCE(sum(gr.score) FILTER (WHERE gr.mastery_eligible = true), 0)::float8 AS score,
			       COALESCE(sum(gr.max_score) FILTER (WHERE gr.mastery_eligible = true), 0)::float8 AS max_score
			FROM learning_attempts la
			LEFT JOIN grading_runs gr ON gr.attempt_id = la.id
			GROUP BY la.session_id
		)
		SELECT sr.day, count(*)::int,
		       COALESCE(sum(ar.answered), 0)::int,
		       COALESCE(sum(ar.confirmed), 0)::int,
		       COALESCE(sum(ar.score), 0)::float8,
		       COALESCE(sum(ar.max_score), 0)::float8,
		       COALESCE(sum(sr.planned_minutes), 0)::int
		FROM session_rollup sr
		LEFT JOIN attempt_rollup ar ON ar.session_id = sr.id
		GROUP BY sr.day
		ORDER BY sr.day`, familyID, studentID, from)
	if err != nil {
		return analytics, err
	}
	defer trendRows.Close()
	for trendRows.Next() {
		var item LearningAnalyticsTrendPointDTO
		var plannedMinutes int
		if err := trendRows.Scan(&item.Date, &item.Sessions, &item.Answered, &item.Confirmed, &item.Score, &item.MaxScore, &plannedMinutes); err != nil {
			return analytics, err
		}
		analytics.Trend = append(analytics.Trend, item)
		analytics.Summary.CompletedSessions += item.Sessions
		analytics.Summary.AnsweredQuestions += item.Answered
		analytics.Summary.ConfirmedAttempts += item.Confirmed
		analytics.Summary.Score += item.Score
		analytics.Summary.MaxScore += item.MaxScore
		analytics.Summary.PlannedMinutes += plannedMinutes
		if item.Sessions > 0 {
			analytics.Summary.ActiveDays++
		}
	}
	if err := trendRows.Err(); err != nil {
		return analytics, err
	}
	if analytics.Summary.MaxScore > 0 && analytics.Summary.ConfirmedAttempts >= 2 {
		ratio := analytics.Summary.Score / analytics.Summary.MaxScore
		analytics.Summary.Ratio = &ratio
	}
	if err := queryer.QueryRow(ctx, `
		SELECT count(*) FILTER (WHERE status = 'due' AND due_at <= now())::int,
		       count(*) FILTER (WHERE status IN ('due', 'queued'))::int
		FROM review_schedule
		WHERE family_id = $1::uuid AND student_id = $2::uuid`, familyID, studentID).
		Scan(&analytics.Summary.DueReviews, &analytics.Summary.ScheduledReviews); err != nil {
		return analytics, err
	}
	if err := queryer.QueryRow(ctx, `
		SELECT count(*) FILTER (WHERE event_type = 'started')::int,
		       count(*) FILTER (WHERE event_type = 'completed')::int,
		       count(*) FILTER (WHERE event_type = 'completed' AND occurred_at <= due_at)::int
		FROM review_schedule_events
		WHERE family_id = $1::uuid AND student_id = $2::uuid AND occurred_at >= $3::timestamptz`, familyID, studentID, from).
		Scan(&analytics.Summary.StartedReviews, &analytics.Summary.CompletedReviews, &analytics.Summary.CompletedOnTime); err != nil {
		return analytics, err
	}
	reviewRows, err := queryer.Query(ctx, `
		SELECT kn.node_key, kn.title, ms.state, rs.status, rs.priority, rs.reason, rs.due_at,
		       GREATEST(0, floor(EXTRACT(EPOCH FROM (now() - rs.due_at)) / 86400))::int
		FROM review_schedule rs
		JOIN mastery_snapshots ms ON ms.id = rs.snapshot_id
		JOIN curricula c ON c.id=ms.curriculum_id
		JOIN knowledge_nodes kn ON kn.id = rs.knowledge_node_id
		WHERE rs.family_id = $1::uuid AND rs.student_id = $2::uuid
		  AND rs.status IN ('due', 'queued')
		ORDER BY CASE WHEN rs.status = 'due' AND rs.due_at <= now() THEN 0 ELSE 1 END,
		         rs.priority DESC, rs.due_at, kn.node_key
		LIMIT 12`, familyID, studentID)
	if err != nil {
		return analytics, err
	}
	defer reviewRows.Close()
	for reviewRows.Next() {
		var item LearningReviewAnalyticsDTO
		if err := reviewRows.Scan(&item.NodeKey, &item.NodeTitle, &item.State, &item.Status, &item.Priority, &item.Reason, &item.DueAt, &item.DaysOverdue); err != nil {
			return analytics, err
		}
		analytics.Reviews = append(analytics.Reviews, item)
	}
	if err := reviewRows.Err(); err != nil {
		return analytics, err
	}
	reviewRows.Close()
	historyRows, err := queryer.Query(ctx, `
		SELECT kn.node_key, kn.title, rse.due_at, rse.occurred_at,
		       GREATEST(0, floor(EXTRACT(EPOCH FROM (rse.occurred_at - rse.due_at)) / 86400))::int
		FROM review_schedule_events rse
		JOIN knowledge_nodes kn ON kn.id = rse.knowledge_node_id
		WHERE rse.family_id = $1::uuid AND rse.student_id = $2::uuid
		  AND rse.event_type = 'completed' AND rse.occurred_at >= $3::timestamptz
		ORDER BY rse.occurred_at DESC
		LIMIT 12`, familyID, studentID, from)
	if err != nil {
		return analytics, err
	}
	defer historyRows.Close()
	for historyRows.Next() {
		var item LearningReviewHistoryDTO
		if err := historyRows.Scan(&item.NodeKey, &item.NodeTitle, &item.DueAt, &item.CompletedAt, &item.DaysOverdue); err != nil {
			return analytics, err
		}
		analytics.History = append(analytics.History, item)
	}
	if err := historyRows.Err(); err != nil {
		return analytics, err
	}
	return analytics, nil
}

func (a *API) getLearningAnalytics(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	currentFamily, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, false)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	days := boundedInt(r.URL.Query().Get("days"), defaultLearningAnalyticsDays, 7, 90)
	analytics, err := readLearningAnalytics(r.Context(), a.db, currentFamily.ID, studentID, days)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": analytics})
}

func (a *API) getLearningHome(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	currentFamily, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, false)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	home := LearningHomeDTO{Sessions: []LearningSessionSummaryDTO{}, Mastery: []MasterySnapshotDTO{}, AvailableSubjects: []map[string]any{}, Assessments: []AssessmentFormDTO{}}
	analytics, err := readLearningAnalytics(r.Context(), a.db, currentFamily.ID, studentID, defaultLearningAnalyticsDays)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	home.Analytics = &analytics
	rows, err := a.db.Query(r.Context(), `
		SELECT id::text, session_type, subject, status, purpose, updated_at
		FROM learning_sessions WHERE family_id = $1::uuid AND student_id = $2::uuid
		ORDER BY updated_at DESC LIMIT 10`, currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	for rows.Next() {
		var item LearningSessionSummaryDTO
		if err := rows.Scan(&item.ID, &item.SessionType, &item.Subject, &item.Status, &item.Purpose, &item.UpdatedAt); err != nil {
			rows.Close()
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		home.Sessions = append(home.Sessions, item)
	}
	rows.Close()
	home.Mastery, err = readMasterySnapshots(r.Context(), a.db, currentFamily.ID, studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if err := a.db.QueryRow(r.Context(), `
		SELECT count(*)::int FROM review_schedule
		WHERE family_id = $1::uuid AND student_id = $2::uuid AND status = 'due' AND due_at <= now()`, currentFamily.ID, studentID).Scan(&home.ReviewDueCount); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var recommendation LearningPracticeRecommendationDTO
	var dueAt *time.Time
	err = a.db.QueryRow(r.Context(), `
		SELECT c.subject, kn.node_key, kn.title, ms.state, rs.reason, rs.due_at
		FROM review_schedule rs
		JOIN mastery_snapshots ms ON ms.id = rs.snapshot_id
		JOIN curricula c ON c.id=ms.curriculum_id
		JOIN knowledge_nodes kn ON kn.id = rs.knowledge_node_id
		WHERE rs.family_id = $1::uuid AND rs.student_id = $2::uuid
		  AND rs.status IN ('due', 'queued')
		ORDER BY CASE WHEN rs.status = 'due' AND rs.due_at <= now() THEN 0 ELSE 1 END, rs.priority DESC, rs.due_at
		LIMIT 1`, currentFamily.ID, studentID).Scan(&recommendation.Subject, &recommendation.NodeKey, &recommendation.NodeTitle, &recommendation.State, &recommendation.Reason, &dueAt)
	if err == nil {
		recommendation.DueAt = dueAt
		home.RecommendedPractice = &recommendation
	} else if !errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var task TaskDTO
	var due *time.Time
	var metadata []byte
	err = a.db.QueryRow(r.Context(), `
		SELECT id::text, goal_id::text, bottleneck_id::text, intervention_id::text, position, task_type, title, description,
		       status, estimated_minutes, due_date, owner, success_criteria, metadata_json, completed_at, updated_at
		FROM tasks WHERE family_id = $1::uuid AND student_id = $2::uuid AND status IN ('todo', 'in_progress')
		  AND task_type IN ('diagnostic', 'practice', 'reassessment')
		  AND metadata_json->>'code' IN ('growth.diagnostic.math', 'growth.diagnostic.english', 'growth.practice.math', 'growth.reassessment.math')
		ORDER BY CASE WHEN status = 'in_progress' THEN 0 ELSE 1 END, due_date NULLS LAST, position LIMIT 1`, currentFamily.ID, studentID).
		Scan(&task.ID, &task.GoalID, &task.BottleneckID, &task.InterventionID, &task.Position, &task.TaskType, &task.Title, &task.Description, &task.Status, &task.EstimatedMinutes, &due, &task.Owner, &task.SuccessCriteria, &metadata, &task.CompletedAt, &task.UpdatedAt)
	if err == nil {
		if due != nil {
			value := due.Format("2006-01-02")
			task.DueDate = &value
		}
		if json.Unmarshal(metadata, &task.Metadata) == nil {
			home.RecommendedTask = &task
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	subjectRows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT c.subject, c.stage, c.grade, c.syllabus_version
		FROM curricula c JOIN question_versions qv ON qv.publish_state = 'published'
		JOIN questions q ON q.id = qv.question_id AND q.curriculum_id = c.id
		JOIN content_rights cr ON cr.question_version_id = qv.id AND cr.status = 'active'
		WHERE c.status = 'published' AND c.stage = (SELECT current_stage FROM students WHERE id = $1::uuid AND family_id = $2::uuid)
		ORDER BY c.stage, c.subject`, studentID, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	for subjectRows.Next() {
		var subject, stage, grade, syllabus string
		if err := subjectRows.Scan(&subject, &stage, &grade, &syllabus); err != nil {
			subjectRows.Close()
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		home.AvailableSubjects = append(home.AvailableSubjects, map[string]any{"subject": subject, "stage": stage, "grade": grade, "syllabusVersion": syllabus})
	}
	subjectRows.Close()
	assessmentRows, err := a.db.Query(r.Context(), `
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
		ORDER BY c.subject,ap.form_kind,af.version DESC`, studentID, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
		return
	}
	for assessmentRows.Next() {
		var form AssessmentFormDTO
		if err := assessmentRows.Scan(&form.ID, &form.Subject, &form.Grade, &form.FormKind, &form.Title, &form.Mode, &form.Version, &form.QuestionCount, &form.TotalMarks, &form.DurationMinutes, &form.ContentHash); err != nil {
			assessmentRows.Close()
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
			return
		}
		home.Assessments = append(home.Assessments, form)
	}
	assessmentRows.Close()
	minutes, err := a.studyBudget(r.Context(), studentID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	studyPlan := buildStudyPlan(home.Mastery, minutes, time.Now().UTC())
	home.StudyPlan = &studyPlan
	// Use the same current evidence for entry recommendations and the study plan.
	home.RecommendedPractice = nil
	for _, action := range studyPlan.Actions {
		if action.SessionType == "practice" || action.SessionType == "reassessment" {
			home.RecommendedPractice = &LearningPracticeRecommendationDTO{Subject: action.Subject, NodeKey: action.NodeKey, NodeTitle: action.NodeTitle, State: action.Reason, Reason: action.Description}
			break
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": home})
}

func (a *API) createLearningSession(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input learningCreateSessionRequest
	if err := learningDecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "LEARNING_REQUEST_INVALID", "Learning session request is invalid")
		return
	}
	if input.Subject == "" && input.FormID == "" {
		input.Subject = "mathematics"
	}
	if input.SessionType == "" {
		input.SessionType = "diagnostic"
	}
	if (input.FormID == "" && !supportedLearningSubject(input.Subject)) || (input.FormID != "" && input.Subject != "" && !supportedLearningSubject(input.Subject)) || (input.SessionType != "diagnostic" && input.SessionType != "practice" && input.SessionType != "reassessment" && input.SessionType != "stage_check" && input.SessionType != "whole_paper") {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "LEARNING_SUBJECT_NOT_READY", "This learning subject is not available in Alpha yet")
		return
	}
	if input.SessionType == "whole_paper" && input.FormID == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "ASSESSMENT_FORM_REQUIRED", "Select a published assessment form")
		return
	}
	if input.Limit == 0 {
		input.Limit = 3
	}
	if input.Limit < 1 || input.Limit > 5 {
		httpx.WriteError(w, r, http.StatusBadRequest, "LEARNING_REQUEST_INVALID", "Question limit must be between 1 and 5")
		return
	}
	studentID := chi.URLParam(r, "studentId")
	currentFamily, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, true)
	if errors.Is(err, errPlanningNotFound) {
		httpx.WriteError(w, r, http.StatusNotFound, "STUDENT_NOT_FOUND", "Student profile was not found")
		return
	}
	if errors.Is(err, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "LEARNING_WRITE_DENIED", "You do not have permission to start a learning session")
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	canonicalRequest, _ := json.Marshal(input)
	key := r.Header.Get("Idempotency-Key")
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "learning.sessions.create:" + studentID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var curriculumID string
	var selectedForm assessmentFormSelection
	hasSelectedForm := strings.TrimSpace(input.FormID) != ""
	if hasSelectedForm {
		selectedForm, err = loadAssessmentForm(r.Context(), tx, input.FormID, studentID, currentFamily.ID)
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, r, http.StatusUnprocessableEntity, "ASSESSMENT_NOT_AVAILABLE", "This assessment form is not available for the current student")
			return
		}
		if err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
			return
		}
		if selectedForm.Mode != "online" {
			httpx.WriteError(w, r, http.StatusUnprocessableEntity, "ASSESSMENT_MODE_UNAVAILABLE", "This assessment form is not an online form")
			return
		}
		if input.Subject == "" {
			input.Subject = selectedForm.Subject
		}
		if input.Subject != selectedForm.Subject {
			httpx.WriteError(w, r, http.StatusUnprocessableEntity, "ASSESSMENT_SUBJECT_MISMATCH", "The assessment subject does not match the selected form")
			return
		}
		expectedSessionType := selectedForm.FormKind
		if input.SessionType == "diagnostic" {
			input.SessionType = expectedSessionType
		} else if input.SessionType != expectedSessionType {
			httpx.WriteError(w, r, http.StatusUnprocessableEntity, "ASSESSMENT_TYPE_MISMATCH", "The assessment type does not match the selected form")
			return
		}
		input.Limit = selectedForm.QuestionCount
	}
	if hasSelectedForm {
		curriculumID = selectedForm.CurriculumID
	} else if err := tx.QueryRow(r.Context(), `
		SELECT c.id::text FROM curricula c JOIN students s ON s.current_stage = c.stage
		WHERE s.id = $2::uuid AND s.family_id = $3::uuid AND c.subject = $1 AND c.status = 'published'
		ORDER BY c.exam_year DESC NULLS LAST LIMIT 1`, input.Subject, studentID, currentFamily.ID).Scan(&curriculumID); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "LEARNING_SUBJECT_NOT_READY", "This learning subject is not available in Alpha yet")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	goalID, err := activeGoalID(r.Context(), tx, currentFamily.ID, studentID)
	if errors.Is(err, errGrowthGoalRequired) {
		goalID, err = "", nil
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var taskID, bottleneckID, interventionID string
	if input.TaskID != "" {
		var taskType, taskCode, taskStatus, goalState, taskNodeKey string
		err = tx.QueryRow(r.Context(), `
			SELECT t.id::text, t.bottleneck_id::text, t.intervention_id::text, t.goal_id::text,
			       t.task_type, COALESCE(t.metadata_json->>'code', ''), t.status, g.state, COALESCE(t.metadata_json->>'nodeKey', '')
			FROM tasks t JOIN education_goals g ON g.id = t.goal_id
			WHERE t.id = $1::uuid AND t.family_id = $2::uuid AND t.student_id = $3::uuid
			FOR UPDATE OF t`, input.TaskID, currentFamily.ID, studentID).Scan(&taskID, &bottleneckID, &interventionID, &goalID, &taskType, &taskCode, &taskStatus, &goalState, &taskNodeKey)
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, r, http.StatusNotFound, "TASK_NOT_FOUND", "Growth task was not found")
			return
		}
		if err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		subject, sessionType, supported := learningTaskSpec(taskType, taskCode)
		if !supported || subject != input.Subject || sessionType != input.SessionType {
			httpx.WriteError(w, r, http.StatusUnprocessableEntity, "LEARNING_TASK_INCOMPATIBLE", "The selected task does not match this subject and session type")
			return
		}
		if taskNodeKey != "" {
			if input.KnowledgeNodeKey != "" && input.KnowledgeNodeKey != taskNodeKey {
				httpx.WriteError(w, r, http.StatusUnprocessableEntity, "LEARNING_TASK_INCOMPATIBLE", "The selected topic does not match the task")
				return
			}
			input.KnowledgeNodeKey = taskNodeKey
		}
		if taskStatus == "completed" || taskStatus == "skipped" || goalState == "archived" || goalState == "achieved" {
			httpx.WriteError(w, r, http.StatusConflict, "LEARNING_TASK_CLOSED", "This task is no longer available to start")
			return
		}
		var existingID string
		err = tx.QueryRow(r.Context(), `SELECT id::text FROM learning_sessions WHERE task_id = $1::uuid AND family_id = $2::uuid AND student_id = $3::uuid AND status IN ('planned','in_progress') ORDER BY created_at DESC LIMIT 1`, taskID, currentFamily.ID, studentID).Scan(&existingID)
		if err == nil {
			session, readErr := readLearningSession(r.Context(), tx, currentFamily.ID, existingID)
			if readErr != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
			response := map[string]any{"data": session}
			if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
			httpx.WriteJSON(w, http.StatusOK, response)
			return
		} else if !errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
	}
	var reviewScheduleID, reviewNodeID string
	var reviewDueAt time.Time
	hasReviewSchedule := false
	if !hasSelectedForm && (input.SessionType == "practice" || input.SessionType == "reassessment") {
		err = tx.QueryRow(r.Context(), `
			SELECT rs.id::text, rs.knowledge_node_id::text, kn.node_key, rs.due_at
			FROM review_schedule rs
			JOIN mastery_snapshots ms ON ms.id = rs.snapshot_id
			JOIN knowledge_nodes kn ON kn.id = rs.knowledge_node_id
			WHERE rs.family_id = $1::uuid AND rs.student_id = $2::uuid AND rs.curriculum_id = $3::uuid
			  AND rs.status IN ('due', 'queued') AND ($4 = '' OR kn.node_key = $4)
			ORDER BY CASE WHEN rs.status = 'due' AND rs.due_at <= now() THEN 0 ELSE 1 END, rs.priority DESC, rs.due_at
			LIMIT 1`, currentFamily.ID, studentID, curriculumID, input.KnowledgeNodeKey).
			Scan(&reviewScheduleID, &reviewNodeID, &input.KnowledgeNodeKey, &reviewDueAt)
		if err == nil {
			hasReviewSchedule = true
		} else if !errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
	}
	purpose := "Confirm subject-level evidence before changing the education plan."
	if input.SessionType == "practice" {
		purpose = "Target the next skill that needs deliberate practice."
	} else if input.SessionType == "reassessment" {
		purpose = "Check whether the targeted skill is ready to re-enter the learning plan."
	} else if input.SessionType == "stage_check" {
		purpose = "Use a rubric review to confirm the quality of a written response."
	} else if input.SessionType == "whole_paper" {
		purpose = "Complete a fixed assessment form so the result can be reviewed as one paper."
	}
	var sessionID string
	err = tx.QueryRow(r.Context(), `
		INSERT INTO learning_sessions(family_id, student_id, goal_id, bottleneck_id, intervention_id, task_id, assessment_form_id, curriculum_id, session_type, subject, purpose, status, planned_minutes, current_position, created_by_user_id, started_at)
		VALUES ($1::uuid, $2::uuid, NULLIF($3, '')::uuid, NULLIF($4, '')::uuid, NULLIF($5, '')::uuid, NULLIF($6, '')::uuid, NULLIF($7, '')::uuid, $8::uuid, $9, $10, $11, 'in_progress', $12, 1, $13::uuid, now())
		RETURNING id::text`, currentFamily.ID, studentID, goalID, bottleneckID, interventionID, taskID, input.FormID, curriculumID, input.SessionType, input.Subject, purpose, func() int {
		if hasSelectedForm {
			return selectedForm.DurationMinutes
		}
		return input.Limit * 4
	}(), principal.User.ID).Scan(&sessionID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if hasReviewSchedule {
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO review_schedule_events(family_id, student_id, review_schedule_id, curriculum_id, knowledge_node_id, learning_session_id, event_type, due_at, metadata_json)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, 'started', $7, jsonb_build_object('sessionType', $8::text, 'subject', $9::text))
			ON CONFLICT (learning_session_id, event_type) DO NOTHING`, currentFamily.ID, studentID, reviewScheduleID, curriculumID, reviewNodeID, sessionID, reviewDueAt, input.SessionType, input.Subject); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
	}
	questionIDs := []string{}
	if hasSelectedForm {
		rows, queryErr := tx.Query(r.Context(), `
			SELECT afi.question_version_id::text
			FROM assessment_form_items afi
			JOIN question_versions qv ON qv.id=afi.question_version_id AND qv.publish_state='published'
			JOIN content_rights cr ON cr.question_version_id=qv.id AND cr.status='active' AND (cr.expires_at IS NULL OR cr.expires_at>now())
			WHERE afi.assessment_form_id=$1::uuid
			ORDER BY afi.position`, input.FormID)
		if queryErr != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
			return
		}
		for rows.Next() {
			var questionID string
			if err := rows.Scan(&questionID); err != nil {
				rows.Close()
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "ASSESSMENT_SERVICE_UNAVAILABLE", "Assessments are temporarily unavailable")
				return
			}
			questionIDs = append(questionIDs, questionID)
		}
		rows.Close()
	} else {
		rows, queryErr := tx.Query(r.Context(), `
            SELECT qv.id::text FROM question_versions qv
            JOIN questions q ON q.id=qv.question_id AND q.curriculum_id=$1::uuid
            JOIN content_rights cr ON cr.question_version_id=qv.id AND cr.status='active' AND (cr.expires_at IS NULL OR cr.expires_at>now()) AND (cr.expires_at IS NULL OR cr.expires_at>now())
            WHERE qv.publish_state='published'
            AND EXISTS(SELECT 1 FROM question_version_nodes qvn JOIN knowledge_nodes kn ON kn.id=qvn.knowledge_node_id WHERE qvn.question_version_id=qv.id AND ($2='' OR kn.node_key=$2))
            AND NOT EXISTS(SELECT 1 FROM question_versions newer WHERE newer.question_id=q.id AND newer.publish_state='published' AND newer.version>qv.version)
            AND ($4<>'reassessment' OR NOT EXISTS(SELECT 1 FROM learning_attempts old JOIN question_versions ov ON ov.id=old.question_version_id WHERE old.student_id=$5::uuid AND ov.question_id=q.id AND old.status='graded'))
            ORDER BY (SELECT count(*) FROM learning_attempts old JOIN question_versions ov ON ov.id=old.question_version_id WHERE old.student_id=$5::uuid AND ov.question_id=q.id),
              CASE WHEN $4='stage_check' THEN CASE WHEN qv.scoring_method='rubric' THEN 0 ELSE 1 END ELSE CASE WHEN qv.scoring_method IN ('exact','numeric') THEN 0 ELSE 1 END END,
              row_number() OVER (PARTITION BY (SELECT min(knowledge_node_id::text) FROM question_version_nodes WHERE question_version_id=qv.id) ORDER BY q.canonical_key),
              q.canonical_key LIMIT $3`, curriculumID, input.KnowledgeNodeKey, input.Limit, input.SessionType, studentID)
		if queryErr != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		for rows.Next() {
			var questionID string
			if err := rows.Scan(&questionID); err != nil {
				rows.Close()
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
			questionIDs = append(questionIDs, questionID)
		}
		rows.Close()
	}
	if hasSelectedForm && len(questionIDs) != selectedForm.QuestionCount {
		httpx.WriteError(w, r, http.StatusConflict, "ASSESSMENT_CONTENT_CHANGED", "The assessment is no longer fully available")
		return
	}
	if len(questionIDs) == 0 {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "LEARNING_CONTENT_EMPTY", "No published questions are available for this assessment")
		return
	}
	for position, questionID := range questionIDs {
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO learning_attempts(family_id, student_id, session_id, question_version_id, position)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5)`, currentFamily.ID, studentID, sessionID, questionID, position+1); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
	}
	if taskID != "" {
		if _, err := tx.Exec(r.Context(), `UPDATE tasks SET status = 'in_progress', updated_at = now() WHERE id = $1::uuid AND family_id = $2::uuid`, taskID, currentFamily.ID); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
	}
	session, err := readLearningSession(r.Context(), tx, currentFamily.ID, sessionID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	response := map[string]any{"data": session}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusCreated, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, response)
}

func supportedLearningSubject(subject string) bool {
	switch subject {
	case "mathematics", "english", "science":
		return true
	default:
		return false
	}
}

func (a *API) getLearningSession(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	sessionID := chi.URLParam(r, "sessionId")
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var studentID string
	if err := a.db.QueryRow(r.Context(), `SELECT student_id::text FROM learning_sessions WHERE id = $1::uuid AND family_id = $2::uuid`, sessionID, currentFamily.ID).Scan(&studentID); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_SESSION_NOT_FOUND", "Learning session was not found")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if _, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, false); err != nil {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_SESSION_NOT_FOUND", "Learning session was not found")
		return
	}
	session, err := readLearningSession(r.Context(), a.db, currentFamily.ID, sessionID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": session})
}

func (a *API) getLearningSessionFeedback(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	sessionID := chi.URLParam(r, "sessionId")
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var studentID, subject, purpose, sessionStatus string
	if err := a.db.QueryRow(r.Context(), `SELECT student_id::text, subject, purpose, status FROM learning_sessions WHERE id = $1::uuid AND family_id = $2::uuid`, sessionID, currentFamily.ID).Scan(&studentID, &subject, &purpose, &sessionStatus); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_SESSION_NOT_FOUND", "Learning session was not found")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if _, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, false); err != nil {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_SESSION_NOT_FOUND", "Learning session was not found")
		return
	}
	rows, err := a.db.Query(r.Context(), `
		SELECT la.id::text, la.position, qv.stem, COALESCE(kn.node_key, ''), COALESCE(kn.title, ''), la.response_json,
		       COALESCE(gr.score, 0)::float8, COALESCE(gr.max_score, qv.max_score)::float8, COALESCE(gr.method, ''),
		       COALESCE(gr.status, 'pending'), COALESCE(gr.confidence, 0)::float8, COALESCE(gr.mastery_eligible, false),
		       COALESCE(gr.result_json, '{}'::jsonb), COALESCE(grv.proposed_result_json, '{}'::jsonb), COALESCE(grv.final_result_json, '{}'::jsonb),
		       COALESCE(grv.id::text, ''), COALESCE(grv.status, ''), COALESCE(grv.reason, '')
		FROM learning_sessions ls
		JOIN learning_attempts la ON la.session_id = ls.id AND la.family_id = ls.family_id
		JOIN question_versions qv ON qv.id = la.question_version_id
		LEFT JOIN LATERAL (
			SELECT kn.node_key, kn.title
			FROM question_version_nodes qvn
			JOIN knowledge_nodes kn ON kn.id = qvn.knowledge_node_id
			WHERE qvn.question_version_id = qv.id
			ORDER BY kn.node_key
			LIMIT 1
		) kn ON TRUE
		LEFT JOIN grading_runs gr ON gr.attempt_id = la.id AND gr.family_id = ls.family_id
		LEFT JOIN grading_reviews grv ON grv.grading_run_id = gr.id AND grv.family_id = ls.family_id
		WHERE ls.id = $1::uuid AND ls.family_id = $2::uuid
		ORDER BY la.position`, sessionID, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning feedback is temporarily unavailable")
		return
	}
	defer rows.Close()
	items := []LearningFeedbackItemDTO{}
	for rows.Next() {
		var item LearningFeedbackItemDTO
		var responseJSON, resultJSON, proposedResultJSON, finalResultJSON []byte
		var reviewReason string
		if err := rows.Scan(&item.AttemptID, &item.Position, &item.QuestionStem, &item.NodeKey, &item.NodeTitle, &responseJSON,
			&item.Score, &item.MaxScore, &item.Method, &item.Status, &item.Confidence, &item.MasteryEligible,
			&resultJSON, &proposedResultJSON, &finalResultJSON, &item.ReviewID, &item.ReviewStatus, &reviewReason); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning feedback is temporarily unavailable")
			return
		}
		item.Response = map[string]any{}
		if len(responseJSON) > 0 {
			_ = json.Unmarshal(responseJSON, &item.Response)
		}
		item.ReviewReason = reviewReason
		item.ReviewRequired = item.Status == "review_required" || item.ReviewStatus == "queued" || item.ReviewStatus == "in_review"
		feedbackJSON := resultJSON
		if (item.ReviewStatus == "approved" || item.ReviewStatus == "rejected") && len(finalResultJSON) > 0 && string(finalResultJSON) != "{}" {
			feedbackJSON = finalResultJSON
		}
		var result struct {
			Feedback   string                    `json:"feedback"`
			Criteria   []rubricProposalCriterion `json:"criteria"`
			Confidence float64                   `json:"confidence"`
		}
		if len(feedbackJSON) > 0 {
			_ = json.Unmarshal(feedbackJSON, &result)
		}
		if len(result.Criteria) == 0 && len(proposedResultJSON) > 0 && string(proposedResultJSON) != "{}" {
			var proposal struct {
				Feedback   string                    `json:"feedback"`
				Criteria   []rubricProposalCriterion `json:"criteria"`
				Confidence float64                   `json:"confidence"`
			}
			_ = json.Unmarshal(proposedResultJSON, &proposal)
			if result.Feedback == "" {
				result.Feedback = proposal.Feedback
			}
			if result.Confidence == 0 {
				result.Confidence = proposal.Confidence
			}
			result.Criteria = proposal.Criteria
		}
		item.Feedback = result.Feedback
		if result.Confidence > 0 && item.Confidence == 0 {
			item.Confidence = result.Confidence
		}
		for _, criterion := range result.Criteria {
			item.Criteria = append(item.Criteria, LearningFeedbackCriterionDTO{ID: criterion.ID, Criterion: criterion.Criterion, Score: criterion.Score, MaxScore: criterion.MaxScore, Status: criterion.Status, Evidence: criterion.Evidence})
		}
		if len(item.Criteria) == 0 && item.Method != "" {
			status := normalizeRubricStatus("", item.Score, item.MaxScore)
			item.Criteria = []LearningFeedbackCriterionDTO{{ID: "correctness", Criterion: "Complete the question", Score: item.Score, MaxScore: item.MaxScore, Status: status, Evidence: "Deterministic scoring result"}}
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning feedback is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": LearningFeedbackDTO{SessionID: sessionID, StudentID: studentID, Status: sessionStatus, Subject: subject, Purpose: purpose, Items: items}})
}

func (a *API) saveLearningAttempt(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input learningSaveAttemptRequest
	if err := learningDecodeJSON(w, r, &input); err != nil || input.Response == nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "LEARNING_REQUEST_INVALID", "Answer must be an object")
		return
	}
	if hints, exists := input.Response["hintsUsed"]; exists {
		number, ok := hints.(float64)
		if !ok || number < 0 || number > 2 || number != math.Trunc(number) {
			httpx.WriteError(w, r, 400, "LEARNING_REQUEST_INVALID", "Hint count is invalid")
			return
		}
	}
	responseJSON, err := json.Marshal(input.Response)
	if err != nil || len(responseJSON) > 8<<10 {
		httpx.WriteError(w, r, http.StatusBadRequest, "LEARNING_REQUEST_INVALID", "Answer is too large")
		return
	}
	attemptID := chi.URLParam(r, "attemptId")
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var studentID, sessionID, status string
	if err := a.db.QueryRow(r.Context(), `
		SELECT student_id::text, session_id::text, status FROM learning_attempts WHERE id = $1::uuid AND family_id = $2::uuid`, attemptID, currentFamily.ID).Scan(&studentID, &sessionID, &status); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_ATTEMPT_NOT_FOUND", "Learning attempt was not found")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if _, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, true); errors.Is(err, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "LEARNING_WRITE_DENIED", "You do not have permission to save this answer")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_ATTEMPT_NOT_FOUND", "Learning attempt was not found")
		return
	}
	if status == "graded" {
		httpx.WriteError(w, r, http.StatusConflict, "LEARNING_SESSION_GRADED", "This learning session has already been graded")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	canonicalRequest, _ := json.Marshal(input)
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "learning.attempts.save:" + attemptID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var lockedStatus, sessionType string
	var startedAt *time.Time
	var minutes int
	if err := tx.QueryRow(r.Context(), `SELECT status,session_type,started_at,planned_minutes FROM learning_sessions WHERE id=$1::uuid AND family_id=$2::uuid FOR UPDATE`, sessionID, currentFamily.ID).Scan(&lockedStatus, &sessionType, &startedAt, &minutes); err != nil {
		httpx.WriteError(w, r, 503, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if lockedStatus != "in_progress" || (sessionType == "whole_paper" && startedAt != nil && !time.Now().Before(startedAt.Add(time.Duration(minutes)*time.Minute))) {
		httpx.WriteError(w, r, 409, "LEARNING_SESSION_CLOSED", "This session no longer accepts answers")
		return
	}
	_, err = tx.Exec(r.Context(), `UPDATE learning_attempts SET response_json = $2::jsonb || jsonb_build_object('hintsUsed', GREATEST(COALESCE((response_json->>'hintsUsed')::int,0),COALESCE(($2::jsonb->>'hintsUsed')::int,0))), status = 'saved', last_saved_at = now(), updated_at = now() WHERE id = $1::uuid AND family_id = $3::uuid`, attemptID, responseJSON, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var attempt LearningAttemptDTO
	if err := tx.QueryRow(r.Context(), `SELECT id::text, position, status, response_json, updated_at, submitted_at FROM learning_attempts WHERE id = $1::uuid`, attemptID).Scan(&attempt.ID, &attempt.Position, &attempt.Status, &responseJSON, &attempt.UpdatedAt, &attempt.SubmittedAt); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	_ = json.Unmarshal(responseJSON, &attempt.Response)
	response := map[string]any{"data": map[string]any{"sessionId": sessionID, "attempt": attempt}}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func (a *API) submitLearningSession(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_SESSION_INVALID", "Sign in to continue")
		return
	}
	var input map[string]any
	if err := learningDecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "LEARNING_REQUEST_INVALID", "Submit request is invalid")
		return
	}
	sessionID := chi.URLParam(r, "sessionId")
	currentFamily, err := a.planningFamily(r.Context(), principal.User.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	var studentID string
	if err := a.db.QueryRow(r.Context(), `SELECT student_id::text FROM learning_sessions WHERE id = $1::uuid AND family_id = $2::uuid`, sessionID, currentFamily.ID).Scan(&studentID); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_SESSION_NOT_FOUND", "Learning session was not found")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if _, _, err := a.learningMembership(r.Context(), principal.User.ID, studentID, true); errors.Is(err, errPlanningDenied) {
		httpx.WriteError(w, r, http.StatusForbidden, "LEARNING_WRITE_DENIED", "You do not have permission to submit this session")
		return
	} else if err != nil {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_SESSION_NOT_FOUND", "Learning session was not found")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	canonicalRequest, _ := json.Marshal(input)
	tx, err := a.db.Begin(r.Context())
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope := "learning.sessions.submit:" + sessionID
	replay, err := idempotency.Claim(r.Context(), tx, principal.User.ID, scope, key, idempotency.RequestHash(canonicalRequest))
	if learningIdempotencyError(w, r, err) {
		return
	}
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if learningReplay(w, r, tx, replay) {
		return
	}
	var goalID, taskID *string
	var curriculumID, sessionType, sessionSubject, sessionStatus string
	if err := tx.QueryRow(r.Context(), `SELECT goal_id::text, task_id::text, curriculum_id::text, session_type, subject, status FROM learning_sessions WHERE id = $1::uuid AND family_id = $2::uuid FOR UPDATE`, sessionID, currentFamily.ID).Scan(&goalID, &taskID, &curriculumID, &sessionType, &sessionSubject, &sessionStatus); err != nil {
		httpx.WriteError(w, r, http.StatusNotFound, "LEARNING_SESSION_NOT_FOUND", "Learning session was not found")
		return
	}
	if sessionStatus == "graded" {
		httpx.WriteError(w, r, http.StatusConflict, "LEARNING_SESSION_GRADED", "This learning session has already been graded")
		return
	}
	rows, err := tx.Query(r.Context(), `
		SELECT la.id::text, la.question_version_id::text, la.position, la.response_json, qv.answer_json, qv.max_score, qv.scoring_method, COALESCE(qv.rubric_version, ''), qvn.knowledge_node_id::text
		FROM learning_attempts la JOIN question_versions qv ON qv.id = la.question_version_id
		LEFT JOIN LATERAL (
			SELECT qvn.knowledge_node_id
			FROM question_version_nodes qvn
			JOIN knowledge_nodes kn ON kn.id = qvn.knowledge_node_id
			WHERE qvn.question_version_id = qv.id
			ORDER BY kn.node_key
			LIMIT 1
		) qvn ON TRUE
		WHERE la.session_id = $1::uuid AND la.family_id = $2::uuid ORDER BY la.position`, sessionID, currentFamily.ID)
	if err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	type gradeInput struct {
		attemptID, questionVersionID, nodeID, method, rubric string
		position                                             int
		response, expected                                   []byte
		score, maxScore                                      float64
		answered, correct, reviewRequired                    bool
		proposedScore                                        *float64
		providerStatus, providerModel                        string
		providerErrorCode                                    string
		providerLatency                                      int64
	}
	inputs := []gradeInput{}
	for rows.Next() {
		var item gradeInput
		if err := rows.Scan(&item.attemptID, &item.questionVersionID, &item.position, &item.response, &item.expected, &item.maxScore, &item.method, &item.rubric, &item.nodeID); err != nil {
			rows.Close()
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		item.score = 0
		item.answered = responseHasValue(item.response)
		item.reviewRequired = item.answered && (item.method == "rubric" || item.method == "human_review")
		item.correct = item.answered && !item.reviewRequired && deterministicAnswerMatches(item.response, item.expected, item.method)
		if item.correct {
			item.score = item.maxScore
		}
		inputs = append(inputs, item)
	}
	rows.Close()
	if len(inputs) == 0 {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "LEARNING_CONTENT_EMPTY", "This learning session has no questions")
		return
	}
	var totalScore, totalMax float64
	answeredCount, correctCount, pendingReviewCount := 0, 0, 0
	for index := range inputs {
		item := &inputs[index]
		totalScore += item.score
		totalMax += item.maxScore
		if item.answered {
			answeredCount++
		}
		if item.correct {
			correctCount++
		}
		if item.reviewRequired {
			pendingReviewCount++
		}
		var answerKey map[string]any
		_ = json.Unmarshal(item.expected, &answerKey)
		feedback, _ := answerKey["explanation"].(string)
		resultJSON, _ := json.Marshal(map[string]any{"correct": item.correct, "answered": item.answered, "ruleVersion": learningRuleVersion, "feedback": feedback})
		confidence := 0.99
		if !item.answered {
			confidence = 0
		}
		if item.reviewRequired {
			proposal := evaluateRubricProposal(item.response, item.expected, item.maxScore, item.rubric)
			providerStatus := "disabled"
			providerErrorCode := ""
			providerModel := ""
			providerLatency := int64(0)
			if a.rubricEvaluator != nil {
				providerModel = rubricProviderModelName(a.rubricEvaluator)
				if rubricProviderSelected(a.rubricEvaluator, item.attemptID+"|"+item.rubric) {
					providerStatus = "fallback"
					providerStartedAt := time.Now()
					if modelProposal, err := a.rubricEvaluator.Evaluate(r.Context(), item.response, item.expected, item.maxScore, item.rubric); err == nil {
						proposal = modelProposal
						providerStatus = "used"
					} else {
						providerErrorCode = rubricProviderErrorCode(err)
					}
					providerLatency = time.Since(providerStartedAt).Milliseconds()
				} else {
					providerErrorCode = "canary_excluded"
				}
			}
			confidence = proposal.Confidence
			item.proposedScore = &proposal.Score
			resultJSON, _ = json.Marshal(proposal)
			item.providerStatus = providerStatus
			item.providerErrorCode = providerErrorCode
			item.providerModel = providerModel
			item.providerLatency = providerLatency
		}
		masteryEligible := item.answered && !item.reviewRequired && independentAnswer(item.response)
		gradingStatus := "succeeded"
		if item.reviewRequired {
			gradingStatus = "review_required"
		}
		var gradingID string
		gradingMethod := item.method
		if gradingMethod == "human_review" {
			gradingMethod = "human"
		}
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO grading_runs(family_id, student_id, attempt_id, method, status, score, max_score, confidence, mastery_eligible, result_json, rubric_version)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10::jsonb, NULLIF($11, ''))
			ON CONFLICT (attempt_id) DO UPDATE SET status = EXCLUDED.status, score = EXCLUDED.score, confidence = EXCLUDED.confidence,
				mastery_eligible = EXCLUDED.mastery_eligible, result_json = EXCLUDED.result_json, rubric_version = EXCLUDED.rubric_version
			RETURNING id::text`, currentFamily.ID, studentID, item.attemptID, gradingMethod, gradingStatus, item.score, item.maxScore, confidence, masteryEligible, resultJSON, item.rubric).Scan(&gradingID); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		if item.reviewRequired {
			if _, err := tx.Exec(r.Context(), `
				INSERT INTO grading_provider_events(family_id, student_id, grading_run_id, provider_status, model_name, subject, session_type, rubric_version, latency_ms, error_code)
				VALUES ($1::uuid, $2::uuid, $3::uuid, $4, NULLIF($5, ''), $6, $7, NULLIF($8, ''), $9, NULLIF($10, ''))
				ON CONFLICT (grading_run_id) DO UPDATE SET provider_status = EXCLUDED.provider_status,
					model_name = EXCLUDED.model_name, latency_ms = EXCLUDED.latency_ms, error_code = EXCLUDED.error_code`, currentFamily.ID, studentID, gradingID, item.providerStatus, item.providerModel, sessionSubject, sessionType, item.rubric, item.providerLatency, item.providerErrorCode); err != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
		}
		if _, err := tx.Exec(r.Context(), `UPDATE learning_attempts SET status = 'graded', submitted_at = now(), updated_at = now() WHERE id = $1::uuid AND family_id = $2::uuid`, item.attemptID, currentFamily.ID); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		if item.answered && !item.reviewRequired && !item.correct {
			responseJSON := item.response
			if len(responseJSON) == 0 {
				responseJSON = []byte("{}")
			}
			correctJSON := item.expected
			if len(correctJSON) == 0 {
				correctJSON = []byte("{}")
			}
			if err := recordWrongAnswer(r.Context(), tx, currentFamily.ID, studentID, item.attemptID, item.questionVersionID, curriculumID, item.nodeID, responseJSON, correctJSON, item.score, item.maxScore, "internal"); err != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
		}
		if sessionType == "reassessment" && item.answered && !item.reviewRequired && independentAnswer(item.response) {
			if err := updateWrongAnswerAfterRetest(r.Context(), tx, currentFamily.ID, studentID, item.nodeID, item.attemptID, item.correct); err != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
		}
		if item.nodeID != "" {
			status := "pending"
			if masteryEligible {
				status = "confirmed"
			}
			evidenceType := "diagnostic"
			if sessionType == "practice" {
				evidenceType = "practice_trend"
			} else if sessionType == "reassessment" {
				evidenceType = "reassessment"
			} else if sessionType == "stage_check" {
				evidenceType = "stage_check"
			}
			if _, err := tx.Exec(r.Context(), `
				INSERT INTO mastery_evidence(family_id, student_id, curriculum_id, knowledge_node_id, attempt_id, grading_run_id, evidence_type, status, score, max_score, confidence)
				SELECT $1::uuid, $2::uuid, ls.curriculum_id, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8, $9, $10
				FROM learning_sessions ls WHERE ls.id = $11::uuid`, currentFamily.ID, studentID, item.nodeID, item.attemptID, gradingID, evidenceType, status, item.score, item.maxScore, confidence, sessionID); err != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
			if masteryEligible {
				if err := refreshMasterySnapshot(r.Context(), tx, currentFamily.ID, studentID, curriculumID, item.nodeID); err != nil {
					httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
					return
				}
			}
		}
		if item.reviewRequired {
			if _, err := tx.Exec(r.Context(), `
				INSERT INTO grading_reviews(family_id, student_id, attempt_id, grading_run_id, status, reason, proposed_score, final_max_score, proposed_result_json)
				VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'queued', $5, $6, $7, $8::jsonb)
				ON CONFLICT (grading_run_id) DO UPDATE SET status = 'queued', reason = EXCLUDED.reason, proposed_score = EXCLUDED.proposed_score,
					final_max_score = EXCLUDED.final_max_score, proposed_result_json = EXCLUDED.proposed_result_json, reviewer_user_id = NULL,
					 reviewer_note = NULL, claimed_at = NULL, resolved_at = NULL, updated_at = now()`, currentFamily.ID, studentID, item.attemptID, gradingID,
				"This answer uses a rubric and must be reviewed before it can affect mastery.", item.proposedScore, item.maxScore, resultJSON); err != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
		}
	}
	if _, err := tx.Exec(r.Context(), `UPDATE learning_sessions SET status = 'graded', submitted_at = now(), completed_at = now(), updated_at = now() WHERE id = $1::uuid AND family_id = $2::uuid`, sessionID, currentFamily.ID); err != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	if sessionType == "practice" || sessionType == "reassessment" {
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO review_schedule_events(family_id, student_id, review_schedule_id, curriculum_id, knowledge_node_id, learning_session_id, event_type, due_at, metadata_json)
			SELECT rse.family_id, rse.student_id, rse.review_schedule_id, rse.curriculum_id, rse.knowledge_node_id,
			       rse.learning_session_id, 'completed', rse.due_at,
			       jsonb_build_object('sessionType', $3::text, 'score', $4::float8, 'maxScore', $5::float8, 'answered', $6::int, 'correct', $7::int)
			FROM review_schedule_events rse
			WHERE rse.family_id = $1::uuid AND rse.learning_session_id = $2::uuid AND rse.event_type = 'started'
			ON CONFLICT (learning_session_id, event_type) DO NOTHING`, currentFamily.ID, sessionID, sessionType, totalScore, totalMax, answeredCount, correctCount); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
	}
	if taskID != nil && *taskID != "" {
		evidenceJSON, _ := json.Marshal(map[string]any{"sessionId": sessionID, "answered": answeredCount, "correct": correctCount, "score": totalScore, "maxScore": totalMax, "ruleVersion": learningRuleVersion})
		if _, err := tx.Exec(r.Context(), `UPDATE tasks SET status = 'completed', completed_at = COALESCE(completed_at, now()), updated_at = now() WHERE id = $1::uuid AND family_id = $2::uuid`, *taskID, currentFamily.ID); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO task_evidence(family_id, student_id, task_id, evidence_type, status, evidence_json, confirmed_by_user_id)
			VALUES ($1::uuid, $2::uuid, $3::uuid, 'diagnostic', 'confirmed', $4::jsonb, $5::uuid)`, currentFamily.ID, studentID, *taskID, evidenceJSON, principal.User.ID); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
		if goalID != nil && *goalID != "" {
			if err := insertDecisionEvent(r.Context(), tx, currentFamily.ID, studentID, *goalID, "learning_diagnostic_completed", principal.User.ID, map[string]any{"sessionId": sessionID, "taskId": *taskID, "score": totalScore, "maxScore": totalMax}); err != nil {
				httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
				return
			}
		}
	}
	if sessionType == "diagnostic" && goalID != nil && *goalID != "" {
		if err := ensureGrowthPlan(r.Context(), tx, currentFamily.ID, studentID, *goalID); err != nil {
			httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
			return
		}
	}
	response := map[string]any{"data": map[string]any{"sessionId": sessionID, "status": "graded", "score": totalScore, "maxScore": totalMax, "answered": answeredCount, "correct": correctCount, "reviewRequired": pendingReviewCount > 0, "pendingReviewCount": pendingReviewCount, "ruleVersion": learningRuleVersion}}
	if err := idempotency.Complete(r.Context(), tx, principal.User.ID, scope, key, http.StatusOK, response); err != nil || tx.Commit(r.Context()) != nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "LEARNING_SERVICE_UNAVAILABLE", "Learning is temporarily unavailable")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response)
}

func deterministicAnswerMatches(responseJSON, expectedJSON []byte, method string) bool {
	var response, expected map[string]any
	if json.Unmarshal(responseJSON, &response) != nil || json.Unmarshal(expectedJSON, &expected) != nil {
		return false
	}
	actual := response["value"]
	want := expected["value"]
	if method == "exact" {
		return strings.EqualFold(strings.TrimSpace(toString(actual)), strings.TrimSpace(toString(want)))
	}
	actualNumber, actualOK := toNumber(actual)
	wantNumber, wantOK := toNumber(want)
	if !actualOK || !wantOK {
		return false
	}
	tolerance, _ := toNumber(expected["tolerance"])
	return math.Abs(actualNumber-wantNumber) <= tolerance
}

func evaluateRubricProposal(responseJSON, expectedJSON []byte, maxScore float64, rubricVersion string) rubricProposal {
	proposal := rubricProposal{
		Source:          "heuristic_rubric_proposal",
		RubricVersion:   rubricVersion,
		MaxScore:        maxScore,
		Criteria:        []rubricProposalCriterion{},
		Confidence:      0.15,
		MasteryEligible: false,
		ReviewRequired:  true,
	}
	var response, expected map[string]any
	if json.Unmarshal(responseJSON, &response) != nil || json.Unmarshal(expectedJSON, &expected) != nil {
		proposal.Feedback = "The answer could not be parsed safely; a reviewer must score it manually."
		return proposal
	}
	answer := strings.TrimSpace(toString(response["value"]))
	criteria, ok := expected["criteria"].([]any)
	if !ok || len(criteria) == 0 || answer == "" {
		proposal.Feedback = "The response has no usable rubric evidence; a reviewer must score it manually."
		return proposal
	}
	for index, rawCriterion := range criteria {
		criterion, ok := rawCriterion.(string)
		if !ok || strings.TrimSpace(criterion) == "" {
			continue
		}
		status, evidence := matchRubricCriterion(criterion, answer)
		score := 0.0
		if status == "met" {
			score = 1
		} else if status == "partial" {
			score = 0.5
		}
		proposal.Criteria = append(proposal.Criteria, rubricProposalCriterion{
			ID:        "criterion-" + strconv.Itoa(index+1),
			Criterion: criterion,
			Score:     score,
			MaxScore:  1,
			Status:    status,
			Evidence:  evidence,
		})
		proposal.Score += score
	}
	proposal.Confidence = math.Min(0.6, 0.2+0.1*float64(len(proposal.Criteria)))
	if len(proposal.Criteria) == 0 {
		proposal.Feedback = "The rubric criteria could not be interpreted safely; a reviewer must score it manually."
		return proposal
	}
	missing := 0
	partial := 0
	for _, criterion := range proposal.Criteria {
		if criterion.Status == "missing" {
			missing++
		} else if criterion.Status == "partial" {
			partial++
		}
	}
	switch {
	case missing > 0:
		proposal.Feedback = "The draft feedback should ask the student to address the missing rubric evidence."
	case partial > 0:
		proposal.Feedback = "The draft feedback should ask the student to make the partially supported step more explicit."
	default:
		proposal.Feedback = "The response contains evidence for each rubric criterion; a reviewer must still confirm the score."
	}
	return proposal
}

func matchRubricCriterion(criterion, answer string) (string, string) {
	answerLower := strings.ToLower(answer)
	terms := rubricCriterionTerms(strings.ToLower(criterion))
	matches := []string{}
	for _, term := range terms {
		if strings.Contains(answerLower, term) {
			matches = append(matches, term)
		}
	}
	if len(matches) >= 2 {
		return "met", "Matched terms: " + strings.Join(matches, ", ") + ". Answer excerpt: " + rubricAnswerExcerpt(answer)
	}
	if len(matches) == 1 {
		return "partial", "Matched term: " + matches[0] + ". Answer excerpt: " + rubricAnswerExcerpt(answer)
	}
	return "missing", "No matching evidence was found in the submitted answer."
}

func rubricCriterionTerms(criterion string) []string {
	termGroups := []struct {
		needles []string
		terms   []string
	}{
		{needles: []string{"operation", "estimate"}, terms: []string{"estimate", "operation", "calculate", "calculation", "check", "multiply", "divide", "add", "subtract", "round", "approximate", "inverse"}},
		{needles: []string{"why", "reasonableness", "reasonable", "tests"}, terms: []string{"because", "reasonableness", "reasonable", "verify", "confirm", "accurate", "close", "makes sense", "compare"}},
	}
	for _, group := range termGroups {
		for _, needle := range group.needles {
			if strings.Contains(criterion, needle) {
				return group.terms
			}
		}
	}
	words := strings.FieldsFunc(criterion, func(r rune) bool { return r < 'a' || r > 'z' })
	terms := []string{}
	for _, word := range words {
		if len(word) >= 5 && !containsRubricStopWord(word) {
			terms = append(terms, word)
		}
	}
	return terms
}

func containsRubricStopWord(word string) bool {
	for _, stopWord := range []string{"identifies", "explains", "include", "would", "check", "tests", "answer"} {
		if word == stopWord {
			return true
		}
	}
	return false
}

func rubricAnswerExcerpt(answer string) string {
	const maxExcerpt = 180
	if len([]rune(answer)) <= maxExcerpt {
		return answer
	}
	return string([]rune(answer)[:maxExcerpt]) + "…"
}

func responseHasValue(responseJSON []byte) bool {
	var response map[string]any
	if json.Unmarshal(responseJSON, &response) != nil {
		return false
	}
	value, exists := response["value"]
	if !exists || value == nil {
		return false
	}
	if text, ok := value.(string); ok {
		return strings.TrimSpace(text) != ""
	}
	return true
}

func toString(value any) string {
	switch typed := value.(type) {
	case string:
		return typed
	case float64:
		return strconv.FormatFloat(typed, 'f', -1, 64)
	default:
		return ""
	}
}

func toNumber(value any) (float64, bool) {
	switch typed := value.(type) {
	case float64:
		return typed, true
	case json.Number:
		value, err := typed.Float64()
		return value, err == nil
	case string:
		value, err := strconv.ParseFloat(strings.TrimSpace(typed), 64)
		return value, err == nil
	default:
		return 0, false
	}
}

func readLearningSession(ctx context.Context, queryer learningQueryer, familyID, sessionID string) (LearningSessionDTO, error) {
	var session LearningSessionDTO
	if err := queryer.QueryRow(ctx, `
		SELECT id::text, student_id::text, goal_id::text, bottleneck_id::text, task_id::text, assessment_form_id::text, curriculum_id::text,
		       session_type, subject, purpose, status, planned_minutes, current_position, started_at, submitted_at, completed_at, created_at, updated_at
		FROM learning_sessions WHERE id = $1::uuid AND family_id = $2::uuid`, sessionID, familyID).Scan(
		&session.ID, &session.StudentID, &session.GoalID, &session.BottleneckID, &session.TaskID, &session.AssessmentFormID, &session.CurriculumID,
		&session.SessionType, &session.Subject, &session.Purpose, &session.Status, &session.PlannedMinutes, &session.CurrentPosition,
		&session.StartedAt, &session.SubmittedAt, &session.CompletedAt, &session.CreatedAt, &session.UpdatedAt); err != nil {
		return session, err
	}
	session.Attempts = []LearningAttemptDTO{}
	rows, err := queryer.Query(ctx, `
		SELECT la.id::text, la.position, la.status, la.response_json, la.updated_at, la.submitted_at,
		       qv.id::text, qv.item_type, qv.stem, qv.options_json, qv.max_score, qv.estimated_minutes, qv.difficulty,
		       COALESCE(kn.node_key, ''), COALESCE(kn.title, '')
		FROM learning_attempts la JOIN question_versions qv ON qv.id = la.question_version_id
		LEFT JOIN LATERAL (
			SELECT kn.node_key, kn.title
			FROM question_version_nodes qvn
			JOIN knowledge_nodes kn ON kn.id = qvn.knowledge_node_id
			WHERE qvn.question_version_id = qv.id
			ORDER BY kn.node_key
			LIMIT 1
		) kn ON TRUE
		WHERE la.session_id = $1::uuid AND la.family_id = $2::uuid ORDER BY la.position`, sessionID, familyID)
	if err != nil {
		return session, err
	}
	defer rows.Close()
	for rows.Next() {
		var item LearningAttemptDTO
		var responseJSON, optionsJSON []byte
		if err := rows.Scan(&item.ID, &item.Position, &item.Status, &responseJSON, &item.UpdatedAt, &item.SubmittedAt,
			&item.Question.ID, &item.Question.ItemType, &item.Question.Stem, &optionsJSON, &item.Question.MaxScore, &item.Question.EstimatedMinutes, &item.Question.Difficulty, &item.Question.NodeKey, &item.Question.NodeTitle); err != nil {
			return session, err
		}
		if len(responseJSON) > 0 {
			if err := json.Unmarshal(responseJSON, &item.Response); err != nil {
				return session, err
			}
		}
		if err := json.Unmarshal(optionsJSON, &item.Question.Options); err != nil {
			return session, err
		}
		item.Question.Position = item.Position
		session.Attempts = append(session.Attempts, item)
	}
	return session, rows.Err()
}
