package httpapi

import (
	"context"
	"encoding/json"
	"sort"
	"time"
)

type StudyPlanAction struct {
	SourceURL   string `json:"sourceUrl,omitempty"`
	Description string `json:"description,omitempty"`
	Subject     string `json:"subject"`
	NodeKey     string `json:"nodeKey"`
	NodeTitle   string `json:"nodeTitle"`
	SessionType string `json:"sessionType"`
	Reason      string `json:"reason"`
	Minutes     int    `json:"minutes"`
}

type StudyPlanDTO struct {
	GeneratedAt     time.Time         `json:"generatedAt"`
	ReviewOn        string            `json:"reviewOn"`
	WeeklyMinutes   int               `json:"weeklyMinutes"`
	BudgetAssumed   bool              `json:"budgetAssumed"`
	AssessedSkills  int               `json:"assessedSkills"`
	AvailableSkills int               `json:"availableSkills"`
	Actions         []StudyPlanAction `json:"actions"`
}

func buildStudyPlan(snapshots []MasterySnapshotDTO, minutes int, now time.Time) StudyPlanDTO {
	plan := StudyPlanDTO{GeneratedAt: now, ReviewOn: now.In(time.FixedZone("SGT", 8*3600)).AddDate(0, 0, 7).Format("2006-01-02"), WeeklyMinutes: minutes, AvailableSkills: len(snapshots), Actions: []StudyPlanAction{}}
	if minutes < 30 || minutes > 600 {
		plan.WeeklyMinutes = 90
		plan.BudgetAssumed = true
	}
	candidates := append([]MasterySnapshotDTO(nil), snapshots...)
	priority := func(item MasterySnapshotDTO) int {
		if item.State == "needs_review" {
			return 0
		}
		if item.ConfirmedCount == 0 {
			return 1
		}
		if item.NextReviewAt != nil && !item.NextReviewAt.After(now) {
			return 2
		}
		if item.State == "developing" {
			return 3
		}
		return 4
	}
	sort.SliceStable(candidates, func(i, j int) bool { return priority(candidates[i]) < priority(candidates[j]) })
	for _, item := range snapshots {
		if item.ConfirmedCount > 0 {
			plan.AssessedSkills++
		}
	}
	count := min(6, len(candidates))
	for index, item := range candidates[:count] {
		kind, reason := "practice", "developing"
		if item.ConfirmedCount == 0 {
			kind, reason = "diagnostic", "insufficient_evidence"
		} else if item.State == "needs_review" {
			reason = "needs_review"
		} else if item.State == "secure" {
			kind, reason = "reassessment", "spaced_review"
		}
		allocated := plan.WeeklyMinutes / count
		if index < plan.WeeklyMinutes%count {
			allocated++
		}
		plan.Actions = append(plan.Actions, StudyPlanAction{SourceURL: item.SourceURL, Description: item.Description, Subject: item.Subject, NodeKey: item.NodeKey, NodeTitle: item.NodeTitle, SessionType: kind, Reason: reason, Minutes: allocated})
	}
	return plan
}

func (a *API) studyBudget(ctx context.Context, studentID string) (int, error) {
	var minutes int
	err := a.db.QueryRow(ctx, `SELECT COALESCE((SELECT CASE WHEN value_status='known' AND jsonb_typeof(value_json)='number' THEN (value_json::text)::numeric::int ELSE 0 END FROM student_profile_fields WHERE student_id=$1::uuid AND field_key='weekly_study_minutes' ORDER BY field_version DESC LIMIT 1),0)`, studentID).Scan(&minutes)
	return minutes, err
}

// Keep only the latest independent answer to each canonical question, within
// 90 days. Repeating a memorised item and using hints cannot establish mastery.
const recentMasteryEvidenceSQL = `
 SELECT DISTINCT ON (q.id) me.*, q.id AS canonical_question_id
 FROM mastery_evidence me
 JOIN grading_runs gr ON gr.id=me.grading_run_id AND gr.mastery_eligible=true AND gr.status='succeeded'
 JOIN learning_attempts la ON la.id=gr.attempt_id
 JOIN question_versions qv ON qv.id=la.question_version_id AND qv.publish_state='published'
 JOIN questions q ON q.id=qv.question_id
 WHERE me.family_id=$1::uuid AND me.student_id=$2::uuid
 AND me.curriculum_id=$3::uuid AND me.knowledge_node_id=$4::uuid
 AND me.status='confirmed' AND me.observed_at>=now()-interval '90 days'
 AND COALESCE(la.response_json->>'hintsUsed','0')='0'
 ORDER BY q.id, me.observed_at DESC, me.id DESC`

func independentAnswer(raw []byte) bool {
	var response map[string]any
	if json.Unmarshal(raw, &response) != nil {
		return false
	}
	hints, ok := response["hintsUsed"]
	if !ok {
		return true
	}
	return hints == float64(0)
}
