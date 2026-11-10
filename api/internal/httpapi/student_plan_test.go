package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPreparationPlanPreservesUnknownScore(t *testing.T) {
	api := &API{}
	for _, stage := range []string{"p5", "p6"} {
		plan, err := api.generateStudentPlan(context.Background(), PSLEPlanProfile{Stage: stage}, "")
		if err != nil || plan.Mode != "preparation" || plan.Profile.ScoreLow != 0 || len(plan.Recommendations) != 0 || len(plan.NextSteps) == 0 {
			t.Fatalf("unexpected preparation plan: %+v, error: %v", plan, err)
		}
	}
	if _, err := api.generateStudentPlan(context.Background(), PSLEPlanProfile{Stage: "secondary_1_2"}, ""); err != errPlanStageUnsupported {
		t.Fatalf("unsupported stage error = %v", err)
	}
}

func TestStudentPreparationToSchoolPlanLifecycle(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	families := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{
		DevMode: true, JWTSecret: "preparation-test-secret-at-least-32-characters", JWTIssuer: "preparation-test", JWTAudience: "preparation-web", HashPepper: "preparation-test-pepper",
	}, families)
	if err != nil {
		t.Fatal(err)
	}
	handler := NewWithOptions(pool, Options{Auth: authService, Family: families, Student: student.NewService(pool, families)})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("preparation-%d@example.test", time.Now().UnixNano()))
	created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students", map[string]any{
		"displayName": "Preparation Test Student", "consent": map[string]any{"accepted": true, "policyVersion": "2026-08-16"},
	}, token, map[string]string{"Idempotency-Key": "preparation-student"})
	if created.Code != 201 {
		t.Fatalf("create student: %s", created.Body.String())
	}
	var studentResult struct {
		Data student.StudentDTO `json:"data"`
	}
	decodeRecorderJSON(t, created, &studentResult)
	studentID := studentResult.Data.ID
	profilePath := "/api/v1/students/" + studentID + "/profile"
	patch := performJSONRequestWithHeaders(t, handler, http.MethodPatch, profilePath, map[string]any{
		"expectedVersion": 1, "onboardingStep": 2, "fields": []map[string]any{{"key": "stage", "status": "known", "value": "p5"}},
	}, token, map[string]string{"Idempotency-Key": "preparation-stage"})
	if patch.Code != 200 {
		t.Fatalf("profile patch: %s", patch.Body.String())
	}
	goal := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/students/"+studentID+"/goals", map[string]any{
		"goalType": "secondary_school", "target": map[string]any{"stage": "secondary"},
	}, token, map[string]string{"Idempotency-Key": "preparation-goal"})
	if goal.Code != 201 {
		t.Fatalf("create goal: %s", goal.Body.String())
	}
	var goalResult struct {
		Data EducationGoalDTO `json:"data"`
	}
	decodeRecorderJSON(t, goal, &goalResult)
	planPath := "/api/v1/students/" + studentID + "/plans"
	body := map[string]any{"goalId": goalResult.Data.ID, "scenario": "psle"}
	result := performJSONRequestWithHeaders(t, handler, http.MethodPost, planPath, body, token, map[string]string{"Idempotency-Key": "preparation-plan"})
	if result.Code != 201 {
		t.Fatalf("create preparation: %s", result.Body.String())
	}
	var saved struct {
		Data struct {
			Plan DecisionPlanDTO `json:"plan"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, result, &saved)
	var snapshot PSLEDecisionPlan
	if err := json.Unmarshal(saved.Data.Plan.Current.Snapshot, &snapshot); err != nil {
		t.Fatal(err)
	}
	if snapshot.Mode != "preparation" || snapshot.Profile.ScoreHigh != 0 || len(snapshot.NextSteps) != 4 {
		t.Fatalf("unexpected preparation: %+v", snapshot)
	}
	planID := saved.Data.Plan.ID
	growth := performJSONRequest(t, handler, http.MethodGet, "/api/v1/students/"+studentID+"/growth", nil, token)
	var growthResult struct {
		Data GrowthDTO `json:"data"`
	}
	decodeRecorderJSON(t, growth, &growthResult)
	if len(growthResult.Data.Tasks) == 0 {
		t.Fatal("saving a plan did not produce growth actions")
	}
	patch = performJSONRequestWithHeaders(t, handler, http.MethodPatch, profilePath, map[string]any{
		"expectedVersion": 2, "onboardingStep": 3, "fields": []map[string]any{
			{"key": "estimated_psle_score", "status": "known", "value": 12},
			{"key": "target_school", "status": "known", "value": "Anglican High School"},
		},
	}, token, map[string]string{"Idempotency-Key": "preparation-score"})
	if patch.Code != 200 {
		t.Fatalf("score patch: %s", patch.Body.String())
	}
	preview := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/plans/"+planID+"/versions:preview", map[string]any{}, token, nil)
	if preview.Code != 200 {
		t.Fatalf("preview: %s", preview.Body.String())
	}
	var currentVersion int
	if err := pool.QueryRow(context.Background(), "SELECT current_version FROM decision_plans WHERE id=$1::uuid", planID).Scan(&currentVersion); err != nil {
		t.Fatal(err)
	}
	if currentVersion != 1 {
		t.Fatal("preview changed the saved version")
	}
	confirmBody := map[string]any{"expectedVersion": 1}
	confirmed := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/plans/"+planID+"/versions:confirm", confirmBody, token, map[string]string{"Idempotency-Key": "preparation-confirm"})
	if confirmed.Code != 200 {
		t.Fatalf("confirm: %s", confirmed.Body.String())
	}
	decodeRecorderJSON(t, confirmed, &saved)
	if err := json.Unmarshal(saved.Data.Plan.Current.Snapshot, &snapshot); err != nil {
		t.Fatal(err)
	}
	if saved.Data.Plan.CurrentVersion != 2 || snapshot.Mode != "school_reference" || len(snapshot.Recommendations) != 6 || snapshot.Profile.Stage != "p5" || snapshot.TargetAssessment == nil || snapshot.TargetAssessment.Gap == nil {
		t.Fatalf("unexpected school plan: %+v", snapshot)
	}
	replay := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/plans/"+planID+"/versions:confirm", confirmBody, token, map[string]string{"Idempotency-Key": "preparation-confirm"})
	if replay.Code != 200 {
		t.Fatalf("confirmation replay: %s", replay.Body.String())
	}
	conflict := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/plans/"+planID+"/versions:confirm", confirmBody, token, map[string]string{"Idempotency-Key": "preparation-stale-confirm"})
	if conflict.Code != 409 {
		t.Fatalf("stale confirm status = %d", conflict.Code)
	}
	patch = performJSONRequestWithHeaders(t, handler, http.MethodPatch, profilePath, map[string]any{
		"expectedVersion": 3, "onboardingStep": 3,
		"fields": []map[string]any{{"key": "estimated_psle_score", "status": "known", "value": 14}},
	}, token, map[string]string{"Idempotency-Key": "preparation-new-score"})
	if patch.Code != 200 {
		t.Fatalf("new score patch: %s", patch.Body.String())
	}
	profileConflict := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/plans/"+planID+"/versions:confirm", map[string]any{
		"expectedVersion": 2, "expectedProfileVersion": 3,
	}, token, map[string]string{"Idempotency-Key": "preparation-stale-profile"})
	if profileConflict.Code != 409 {
		t.Fatalf("stale profile confirm status = %d", profileConflict.Code)
	}
	api := &API{db: pool}
	boundary, err := api.generateStudentPlan(context.Background(), PSLEPlanProfile{Stage: "p6", ScoreLow: 32, ScoreHigh: 32, Ambition: "balanced"}, "")
	if err != nil || boundary.Mode != "preparation" || len(boundary.Recommendations) != 0 {
		t.Fatalf("unsupported score coverage produced school recommendations: %+v, %v", boundary, err)
	}
}

func TestHwaChongBufferedTargetFromRealDataset(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	a := &API{db: pool}
	for _, citizenship := range []string{"singapore_citizen", "permanent_resident", "international_student"} {
		profile := PSLEPlanProfile{Stage: "p5", ScoreLow: 7, ScoreHigh: 7, Ambition: "balanced", TargetSchool: "Hwa Chong", Citizenship: citizenship}
		plan, err := a.generateStudentPlan(context.Background(), profile, "")
		if err != nil {
			t.Fatal(err)
		}
		target := plan.TargetAssessment
		if target == nil || target.Slug != "hwa-chong-institution" || target.PlanningTarget == nil || *target.PlanningTarget != 5 || *target.Gap != 2 || plan.Profile.Citizenship != citizenship {
			t.Fatalf("unexpected target: %+v", target)
		}
		profile.TargetSchoolSlug = "hwa-chong-institution"
		profile.TargetSchool = "Selected school"
		profile.ScoreLow, profile.ScoreHigh = 0, 0
		plan, err = a.generateStudentPlan(context.Background(), profile, "")
		if err != nil || plan.TargetAssessment.Slug != "hwa-chong-institution" || plan.TargetAssessment.Gap != nil {
			t.Fatalf("unknown score target: %+v %v", plan, err)
		}
	}
}

func TestGenderFitSeparatesBoysGirlsAndMixedSchools(t *testing.T) {
	for _, test := range []struct{ student, school, expected string }{
		{"male", "BOYS' SCHOOL", "compatible"},
		{"male", "GIRLS' SCHOOL", "incompatible"},
		{"female", "GIRLS' SCHOOL", "compatible"},
		{"female", "BOYS' SCHOOL", "incompatible"},
		{"male", "CO-ED SCHOOL", "compatible"},
		{"", "BOYS' SCHOOL", "unknown"},
	} {
		if got := genderFit(test.student, test.school); got != test.expected {
			t.Fatalf("genderFit(%q,%q)=%q want %q", test.student, test.school, got, test.expected)
		}
	}
}

func TestStudentGenderIsValidatedForPlanning(t *testing.T) {
	for _, gender := range []string{"", "male", "female", "other"} {
		if err := validatePSLEProfile(PSLEPlanProfile{Stage: "p6", ScoreLow: 8, ScoreHigh: 8, Ambition: "balanced", StudentGender: gender}); err != nil {
			t.Fatalf("gender %q rejected: %v", gender, err)
		}
	}
	if err := validatePSLEProfile(PSLEPlanProfile{Stage: "p6", ScoreLow: 8, ScoreHigh: 8, Ambition: "balanced", StudentGender: "boy"}); err == nil {
		t.Fatal("invalid gender accepted")
	}
}

func TestGenderFiltersRecommendationCandidatesAndFlagsIncompatibleTarget(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	a := &API{db: pool}
	for _, gender := range []string{"male", "female", "other"} {
		candidates, err := a.queryPSLECandidates(context.Background(), PSLEPlanProfile{CoedOnly: false, StudentGender: gender})
		if err != nil {
			t.Fatal(err)
		}
		if len(candidates) < 6 {
			t.Fatalf("%s has too few candidates: %d", gender, len(candidates))
		}
		for _, candidate := range candidates {
			if fit := genderFit(gender, candidate.Gender); fit == "incompatible" {
				t.Fatalf("%s received incompatible %s candidate %s", gender, candidate.Gender, candidate.Name)
			}
		}
	}
	plan, err := a.generateStudentPlan(context.Background(), PSLEPlanProfile{
		Stage: "p5", ScoreLow: 7, ScoreHigh: 7, Ambition: "balanced", StudentGender: "female",
		TargetSchool: "Anglo-Chinese School (Barker Road)", TargetSchoolSlug: "anglo-chinese-barker-road",
	}, "")
	if err != nil {
		t.Fatal(err)
	}
	if plan.TargetAssessment == nil || plan.TargetAssessment.Status != "gender_incompatible" || plan.TargetAssessment.GenderFit != "incompatible" {
		t.Fatalf("target gender mismatch was not surfaced: %+v", plan.TargetAssessment)
	}
}
