package httpapi

import (
	"context"
	"math"
	"strings"
	"time"
	"unicode"
)

type PSLETargetAssessment struct {
	Name           string            `json:"name"`
	Slug           string            `json:"slug,omitempty"`
	Status         string            `json:"status"`
	CutoffHigh     *float64          `json:"cutoffHigh,omitempty"`
	Gap            *float64          `json:"gap,omitempty"`
	AcademicYear   string            `json:"academicYear,omitempty"`
	Programme      string            `json:"programme,omitempty"`
	PlanningTarget *float64          `json:"planningTarget,omitempty"`
	HistoricalGap  *float64          `json:"historicalGap,omitempty"`
	BufferAL       float64           `json:"bufferAL"`
	CutoffPosition string            `json:"cutoffPosition,omitempty"`
	Matches        []PSLETargetMatch `json:"matches,omitempty"`
	SchoolGender   string            `json:"schoolGender,omitempty"`
	GenderFit      string            `json:"genderFit,omitempty"`
}

type PSLETargetMatch struct {
	Name string `json:"name"`
	Slug string `json:"slug"`
}

func normalizeSchoolName(value string) string {
	return strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			return unicode.ToLower(r)
		}
		return ' '
	}, value)), " ")
}

// Resolve only a stable identifier, an exact name, or an unambiguous name prefix.
// Do not turn a spelling guess or an ambiguous shorthand into an admission target.
func resolvePlanTarget(profile PSLEPlanProfile, schools []PSLETargetMatch) *PSLETargetAssessment {
	result := &PSLETargetAssessment{Name: strings.TrimSpace(profile.TargetSchool), Status: "unresolved"}
	query := normalizeSchoolName(profile.TargetSchool)
	var exact, prefixes []PSLETargetMatch
	for _, school := range schools {
		if profile.TargetSchoolSlug != "" {
			if school.Slug == profile.TargetSchoolSlug {
				exact = append(exact, school)
			}
			continue
		}
		name := normalizeSchoolName(school.Name)
		if name == query || normalizeSchoolName(school.Slug) == query {
			exact = append(exact, school)
		} else if len([]rune(query)) >= 4 && strings.HasPrefix(name, query+" ") {
			prefixes = append(prefixes, school)
		}
	}
	matches := exact
	if len(matches) == 0 {
		matches = prefixes
	}
	if len(matches) == 1 {
		result.Name, result.Slug, result.Status = matches[0].Name, matches[0].Slug, "no_cutoff"
	} else if len(matches) > 1 {
		result.Status, result.Matches = "ambiguous", matches
	}
	return result
}

func (a *API) assessPlanTarget(ctx context.Context, profile PSLEPlanProfile) (*PSLETargetAssessment, error) {
	rows, err := a.db.Query(ctx, `SELECT canonical_name, slug FROM institutions WHERE level IN ('secondary', 'mixed') AND status = 'active' AND canonical_name NOT LIKE '%↳%' ORDER BY canonical_name`)
	if err != nil {
		return nil, err
	}
	var schools []PSLETargetMatch
	for rows.Next() {
		var school PSLETargetMatch
		if err := rows.Scan(&school.Name, &school.Slug); err != nil {
			rows.Close()
			return nil, err
		}
		schools = append(schools, school)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	assessment := resolvePlanTarget(profile, schools)
	if assessment.Slug == "" {
		return assessment, nil
	}
	// Target evidence must not disappear when alternative-school filters change.
	unfiltered := profile
	unfiltered.CoedOnly = false
	unfiltered.StudentGender = ""
	candidates, err := a.queryPSLECandidates(ctx, unfiltered)
	if err != nil {
		return nil, err
	}
	for _, candidate := range candidates {
		if candidate.Slug != assessment.Slug {
			continue
		}
		cutoff := candidate.CutoffHigh
		assessment.Status, assessment.CutoffHigh = "historical_reference", &cutoff
		assessment.SchoolGender = candidate.Gender
		assessment.GenderFit = genderFit(profile.StudentGender, candidate.Gender)
		if assessment.GenderFit == "incompatible" {
			assessment.Status = "gender_incompatible"
		}
		assessment.AcademicYear, assessment.Programme = candidate.AcademicYear, candidate.Programme
		applyTargetBuffer(assessment, profile.ScoreHigh)
		break
	}
	return assessment, nil
}

func genderFit(studentGender, schoolGender string) string {
	if studentGender != "male" && studentGender != "female" {
		return "unknown"
	}
	switch {
	case schoolGender == "CO-ED SCHOOL":
		return "compatible"
	case studentGender == "male" && schoolGender == "BOYS' SCHOOL":
		return "compatible"
	case studentGender == "female" && schoolGender == "GIRLS' SCHOOL":
		return "compatible"
	default:
		return "incompatible"
	}
}

// The one-AL buffer is a planning preference, never an official cutoff or guarantee.
func applyTargetBuffer(assessment *PSLETargetAssessment, score int) {
	if assessment.CutoffHigh == nil {
		return
	}
	cutoff := *assessment.CutoffHigh
	target := math.Max(4, cutoff-1)
	assessment.PlanningTarget, assessment.BufferAL = &target, cutoff-target
	if score == 0 {
		return
	}
	gap := math.Max(0, float64(score)-target)
	historicalGap := math.Max(0, float64(score)-cutoff)
	assessment.Gap, assessment.HistoricalGap = &gap, &historicalGap
	switch {
	case float64(score) > cutoff:
		assessment.CutoffPosition = "above_cutoff"
	case float64(score) == cutoff:
		assessment.CutoffPosition = "at_cutoff"
	default:
		assessment.CutoffPosition = "below_cutoff"
	}
}

// A missing estimate produces an actionable preparation plan, never default scores.
func preparationPlan(profile PSLEPlanProfile, reason string) PSLEDecisionPlan {
	return PSLEDecisionPlan{
		Scenario: "psle", Mode: "preparation", Version: 1, Profile: profile,
		Recommendations: []PSLERecommendation{}, Risks: []PlanRisk{}, AppliedSteering: []string{},
		Limitations: []string{reason, "admission_not_guaranteed"},
		NextSteps:   []string{"confirm_score", "subject_diagnostic", "compare_schools", "review_calendar"},
		GeneratedAt: time.Now().UTC(),
	}
}

func (a *API) generateStudentPlan(ctx context.Context, profile PSLEPlanProfile, message string) (PSLEDecisionPlan, error) {
	if profile.Stage != "p5" && profile.Stage != "p6" {
		return PSLEDecisionPlan{}, errPlanStageUnsupported
	}
	if profile.ScoreLow == 0 || profile.ScoreHigh == 0 {
		plan := preparationPlan(profile, "score_unknown")
		return a.enrichStudentPlan(ctx, plan)
	}
	plan, err := a.generatePSLEPlan(ctx, profile, message)
	if err != nil {
		return PSLEDecisionPlan{}, err
	}
	plan.Mode = "school_reference"
	plan.NextSteps = []string{"subject_diagnostic", "compare_schools", "review_calendar"}
	plan.Limitations = appendUnique(plan.Limitations, "pg3_ip_coverage_only")
	plan.Limitations = appendUnique(plan.Limitations, "eligibility_not_fully_verified")
	if plan.Profile.StudentGender == "" || plan.Profile.StudentGender == "other" {
		plan.Limitations = appendUnique(plan.Limitations, "student_gender_unknown")
	}
	if profile.Stage == "p5" {
		plan.Limitations = appendUnique(plan.Limitations, "p5_early_reference")
	}
	matched := false
	for _, recommendation := range plan.Recommendations {
		if recommendation.CutoffHigh >= float64(plan.Profile.ScoreHigh) {
			matched = true
		}
	}
	if !matched {
		plan.Mode = "preparation"
		plan.Limitations = appendUnique(plan.Limitations, "no_matching_cutoff_in_coverage")
		plan.Recommendations = []PSLERecommendation{}
		plan.Risks = []PlanRisk{}
		plan.NextSteps = []string{"confirm_score", "subject_diagnostic", "explore_pathways", "review_calendar"}
	}
	return a.enrichStudentPlan(ctx, plan)
}

func (a *API) enrichStudentPlan(ctx context.Context, plan PSLEDecisionPlan) (PSLEDecisionPlan, error) {
	plan.RuleVersion = planningRuleVersion
	if strings.TrimSpace(plan.Profile.TargetSchool) != "" || plan.Profile.TargetSchoolSlug != "" {
		assessment, err := a.assessPlanTarget(ctx, plan.Profile)
		if err != nil {
			return PSLEDecisionPlan{}, err
		}
		plan.TargetAssessment = assessment
	}
	plan.LearningStrategy = buildPSLELearningStrategy(plan.Profile, plan.TargetAssessment, plan.GeneratedAt)
	if plan.Profile.LearningEvidence != nil {
		studyPlan := buildStudyPlan(plan.Profile.LearningEvidence, plan.Profile.WeeklyStudyMinutes, plan.GeneratedAt)
		plan.LearningPlan = &studyPlan
	}
	return plan, nil
}
