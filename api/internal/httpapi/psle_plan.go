package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

type PSLEPlanRequest struct {
	Message        string          `json:"message"`
	CurrentVersion int             `json:"currentVersion"`
	Profile        PSLEPlanProfile `json:"profile"`
}

type PSLEPlanProfile struct {
	LearningEvidence          []MasterySnapshotDTO `json:"-"`
	ProfileVersion            int                  `json:"profileVersion,omitempty"`
	Stage                     string               `json:"stage"`
	ScoreLow                  int                  `json:"scoreLow"`
	ScoreHigh                 int                  `json:"scoreHigh"`
	PostalCode                string               `json:"postalCode,omitempty"`
	CoedOnly                  bool                 `json:"coedOnly"`
	PreferIP                  bool                 `json:"preferIp"`
	Ambition                  string               `json:"ambition"`
	Citizenship               string               `json:"citizenship,omitempty"`
	StudentGender             string               `json:"studentGender,omitempty"`
	TargetSchool              string               `json:"targetSchool,omitempty"`
	TargetSchoolSlug          string               `json:"targetSchoolSlug,omitempty"`
	SubjectALs                map[string]int       `json:"subjectALs,omitempty"`
	WeeklyStudyMinutes        int                  `json:"weeklyStudyMinutes,omitempty"`
	StudentLabel              string               `json:"studentLabel,omitempty"`
	CompletedLearningSessions int                  `json:"completedLearningSessions"`
}

type PlanEvidence struct {
	ID             string    `json:"id"`
	Kind           string    `json:"kind"`
	Label          string    `json:"label"`
	SourceDocument int64     `json:"sourceDocumentId"`
	URL            string    `json:"url"`
	RetrievedAt    time.Time `json:"retrievedAt"`
	Method         string    `json:"method"`
}

type PSLERecommendation struct {
	InstitutionID int64          `json:"institutionId"`
	Slug          string         `json:"slug"`
	Name          string         `json:"name"`
	Band          string         `json:"band"`
	Programme     string         `json:"programme"`
	CutoffLow     float64        `json:"cutoffLow"`
	CutoffHigh    float64        `json:"cutoffHigh"`
	AcademicYear  string         `json:"academicYear"`
	Trend         string         `json:"trend"`
	Confidence    string         `json:"confidence"`
	PlanningArea  string         `json:"planningArea,omitempty"`
	Gender        string         `json:"gender,omitempty"`
	Integrated    bool           `json:"integratedProgramme"`
	Changed       bool           `json:"changed"`
	Evidence      []PlanEvidence `json:"evidence"`
}

type PlanRisk struct {
	Code        string `json:"code"`
	Severity    string `json:"severity"`
	SchoolName  string `json:"schoolName,omitempty"`
	Description string `json:"description,omitempty"`
}

type PSLEDecisionPlan struct {
	LearningPlan     *StudyPlanDTO         `json:"learningPlan,omitempty"`
	RuleVersion      string                `json:"ruleVersion,omitempty"`
	Mode             string                `json:"mode,omitempty"`
	NextSteps        []string              `json:"nextSteps,omitempty"`
	TargetAssessment *PSLETargetAssessment `json:"targetAssessment,omitempty"`
	LearningStrategy *PSLELearningStrategy `json:"learningStrategy,omitempty"`
	Scenario         string                `json:"scenario"`
	Version          int                   `json:"version"`
	Profile          PSLEPlanProfile       `json:"profile"`
	Recommendations  []PSLERecommendation  `json:"recommendations"`
	Risks            []PlanRisk            `json:"risks"`
	AppliedSteering  []string              `json:"appliedSteering"`
	Limitations      []string              `json:"limitations"`
	GeneratedAt      time.Time             `json:"generatedAt"`
	DataAsOf         time.Time             `json:"dataAsOf"`
}

type psleCandidate struct {
	InstitutionID      int64
	Slug               string
	Name               string
	Gender             string
	PlanningArea       string
	Integrated         bool
	Programme          string
	CutoffLow          float64
	CutoffHigh         float64
	AcademicYear       string
	CurrentDocumentID  int64
	CurrentURL         string
	CurrentRetrievedAt time.Time
	HistoricalAverage  *float64
	HistoricalYears    int
	HistoryDocumentID  *int64
	HistoryURL         *string
	HistoryRetrievedAt *time.Time
	ProfileDocumentID  int64
	ProfileURL         string
	ProfileRetrievedAt time.Time
}

func (a *API) createPSLEPlan(w http.ResponseWriter, r *http.Request) {
	var request PSLEPlanRequest
	decoder := jsonDecoder(w, r)
	if err := decoder.Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid plan request")
		return
	}
	if request.CurrentVersion < 0 || request.CurrentVersion > 1_000_000 {
		writeError(w, http.StatusBadRequest, "currentVersion must be between 0 and 1000000")
		return
	}

	profile, applied := applyPSLESteering(request.Profile, request.Message)
	if err := validatePSLEProfile(profile); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	plan, err := a.generatePSLEPlan(r.Context(), profile, request.Message)
	if err != nil {
		if errors.Is(err, errInsufficientPlanCandidates) {
			writeError(w, http.StatusUnprocessableEntity, "insufficient candidates for a six-choice plan")
			return
		}
		writeError(w, http.StatusInternalServerError, "query PSLE planning candidates")
		return
	}

	plan.Version = max(request.CurrentVersion, 0) + 1
	plan.AppliedSteering = applied
	writeJSON(w, http.StatusOK, map[string]any{"data": plan})
}

var errInsufficientPlanCandidates = errors.New("insufficient plan candidates")

func (a *API) generatePSLEPlan(ctx context.Context, profile PSLEPlanProfile, message string) (PSLEDecisionPlan, error) {
	profile, applied := applyPSLESteering(profile, message)
	if err := validatePSLEProfile(profile); err != nil {
		return PSLEDecisionPlan{}, err
	}
	candidates, err := a.queryPSLECandidates(ctx, profile)
	if err != nil {
		return PSLEDecisionPlan{}, err
	}
	if len(candidates) < 6 {
		return PSLEDecisionPlan{}, errInsufficientPlanCandidates
	}
	recommendations := selectPSLERecommendations(candidates, profile)
	risks := buildPSLERisks(recommendations)
	limitations := []string{"historical_cutoff_not_probability", "admission_not_guaranteed"}
	if profile.PostalCode == "" {
		limitations = append(limitations, "postcode_missing")
	} else {
		limitations = append(limitations, "travel_time_not_computed")
	}
	normalizedMessage := strings.ToLower(strings.TrimSpace(message))
	if matchesSteering(normalizedMessage, "travel") {
		limitations = appendUnique(limitations, "travel_time_not_computed")
	}
	dataAsOf := time.Time{}
	for _, recommendation := range recommendations {
		for _, evidence := range recommendation.Evidence {
			if evidence.RetrievedAt.After(dataAsOf) {
				dataAsOf = evidence.RetrievedAt
			}
		}
	}
	return PSLEDecisionPlan{
		Scenario:        "psle",
		Version:         1,
		Profile:         profile,
		Recommendations: recommendations,
		Risks:           risks,
		AppliedSteering: applied,
		Limitations:     limitations,
		GeneratedAt:     time.Now().UTC(),
		DataAsOf:        dataAsOf,
	}, nil
}

func jsonDecoder(w http.ResponseWriter, r *http.Request) *json.Decoder {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	decoder.DisallowUnknownFields()
	return decoder
}

func applyPSLESteering(profile PSLEPlanProfile, message string) (PSLEPlanProfile, []string) {
	if profile.Stage == "" {
		profile.Stage = "p6"
	}
	if profile.ScoreLow == 0 {
		profile.ScoreLow = 8
	}
	if profile.ScoreHigh == 0 {
		profile.ScoreHigh = 12
	}
	if profile.Ambition == "" {
		profile.Ambition = "balanced"
	}

	normalized := strings.ToLower(strings.TrimSpace(message))
	applied := make([]string, 0, 4)
	if match := scoreRangePattern.FindStringSubmatch(normalized); len(match) == 3 {
		low, lowErr := strconv.Atoi(match[1])
		high, highErr := strconv.Atoi(match[2])
		if lowErr == nil && highErr == nil {
			if low > high {
				low, high = high, low
			}
			profile.ScoreLow = low
			profile.ScoreHigh = high
			applied = append(applied, "score_range_updated")
		}
	}
	if matchesSteering(normalized, "coed_only") {
		profile.CoedOnly = true
		applied = append(applied, "coed_only")
	}
	if matchesSteering(normalized, "single_gender_allowed") {
		profile.CoedOnly = false
		applied = append(applied, "single_gender_allowed")
	}
	if matchesSteering(normalized, "avoid_ip") {
		profile.PreferIP = false
		applied = append(applied, "ip_preference_removed")
	} else if matchesSteering(normalized, "prefer_ip") {
		profile.PreferIP = true
		applied = append(applied, "ip_preferred")
	}
	if matchesSteering(normalized, "more_reach") {
		profile.Ambition = "more_reach"
		applied = append(applied, "more_reach")
	}
	if matchesSteering(normalized, "safer") {
		profile.Ambition = "safer"
		applied = append(applied, "safer")
	}
	return profile, applied
}

func validatePSLEProfile(profile PSLEPlanProfile) error {
	if profile.Stage != "p6" && profile.Stage != "p5" {
		return errors.New("PSLE planning currently supports stages p5 and p6")
	}
	if profile.ScoreLow < 4 || profile.ScoreHigh > 32 || profile.ScoreLow > profile.ScoreHigh {
		return errors.New("score range must be between AL 4 and AL 32")
	}
	if profile.Ambition != "balanced" && profile.Ambition != "more_reach" && profile.Ambition != "safer" {
		return errors.New("ambition must be balanced, more_reach, or safer")
	}
	if profile.StudentGender != "" && profile.StudentGender != "male" && profile.StudentGender != "female" && profile.StudentGender != "other" {
		return errors.New("student gender must be male, female, other, or empty")
	}
	return nil
}

func (a *API) queryPSLECandidates(ctx context.Context, profile PSLEPlanProfile) ([]psleCandidate, error) {
	rows, err := a.db.Query(ctx, `
		SELECT i.id, i.slug, i.canonical_name,
		       COALESCE(p.gender, ''), COALESCE(p.planning_area, ''), COALESCE(p.integrated_programme, false),
		       c.stream, c.score_low, c.score_high, c.academic_year,
		       d.id, d.url, d.retrieved_at,
		       (SELECT avg(c2.score_high)
		          FROM admission_cutoffs c2
		         WHERE c2.institution_id = i.id
		           AND c2.academic_year IN ('2024', '2025')
		           AND c2.score_system = 'PSLE_AL'
		           AND c2.score_high BETWEEN 4 AND 30
		           AND c2.programme IN ('O-LEVEL', 'IP', 'PG3')) AS historical_average,
		       (SELECT count(DISTINCT c2.academic_year)
		          FROM admission_cutoffs c2
		         WHERE c2.institution_id = i.id
		           AND c2.academic_year IN ('2024', '2025')
		           AND c2.score_system = 'PSLE_AL'
		           AND c2.score_high BETWEEN 4 AND 30
		           AND c2.programme IN ('O-LEVEL', 'IP', 'PG3')) AS historical_years,
		       (SELECT d2.id
		          FROM admission_cutoffs c2 JOIN raw_documents d2 ON d2.id = c2.source_document_id
		         WHERE c2.institution_id = i.id AND c2.academic_year IN ('2024', '2025')
		           AND c2.score_system = 'PSLE_AL' AND c2.score_high BETWEEN 4 AND 30
		           AND c2.programme IN ('O-LEVEL', 'IP', 'PG3')
		         ORDER BY c2.academic_year DESC LIMIT 1) AS history_document_id,
		       (SELECT d2.url
		          FROM admission_cutoffs c2 JOIN raw_documents d2 ON d2.id = c2.source_document_id
		         WHERE c2.institution_id = i.id AND c2.academic_year IN ('2024', '2025')
		           AND c2.score_system = 'PSLE_AL' AND c2.score_high BETWEEN 4 AND 30
		           AND c2.programme IN ('O-LEVEL', 'IP', 'PG3')
		         ORDER BY c2.academic_year DESC LIMIT 1) AS history_url,
		       (SELECT d2.retrieved_at
		          FROM admission_cutoffs c2 JOIN raw_documents d2 ON d2.id = c2.source_document_id
		         WHERE c2.institution_id = i.id AND c2.academic_year IN ('2024', '2025')
		           AND c2.score_system = 'PSLE_AL' AND c2.score_high BETWEEN 4 AND 30
		           AND c2.programme IN ('O-LEVEL', 'IP', 'PG3')
		         ORDER BY c2.academic_year DESC LIMIT 1) AS history_retrieved_at,
		       pd.id, pd.url, pd.retrieved_at
		  FROM admission_cutoffs c
		  JOIN institutions i ON i.id = c.institution_id
		  JOIN institution_profiles p ON p.institution_id = i.id
		  JOIN raw_documents d ON d.id = c.source_document_id
		  JOIN raw_documents pd ON pd.id = p.source_document_id
		 WHERE i.level IN ('secondary', 'mixed')
		   AND i.status = 'active'
		   AND i.canonical_name NOT LIKE '%↳%'
		   AND c.academic_year = '2026'
		   AND c.stage = 'secondary'
		   AND c.score_system = 'PSLE_AL_OR_PROFILE'
		   AND c.stream IN ('PG3', 'IP')
		   AND c.affiliation = 'non-affiliated'
		   AND c.score_low BETWEEN 4 AND 30
		   AND c.score_high BETWEEN 4 AND 30
			AND ($1::boolean = false OR p.gender = 'CO-ED SCHOOL')
			AND ($2::text IN ('', 'other') OR ($2::text = 'male' AND p.gender IN ('BOYS'' SCHOOL', 'CO-ED SCHOOL')) OR ($2::text = 'female' AND p.gender IN ('GIRLS'' SCHOOL', 'CO-ED SCHOOL')))
		 ORDER BY i.canonical_name, c.stream`, profile.CoedOnly, profile.StudentGender)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	byInstitution := make(map[int64]psleCandidate)
	for rows.Next() {
		var candidate psleCandidate
		if err := rows.Scan(
			&candidate.InstitutionID, &candidate.Slug, &candidate.Name,
			&candidate.Gender, &candidate.PlanningArea, &candidate.Integrated,
			&candidate.Programme, &candidate.CutoffLow, &candidate.CutoffHigh, &candidate.AcademicYear,
			&candidate.CurrentDocumentID, &candidate.CurrentURL, &candidate.CurrentRetrievedAt,
			&candidate.HistoricalAverage, &candidate.HistoricalYears,
			&candidate.HistoryDocumentID, &candidate.HistoryURL, &candidate.HistoryRetrievedAt,
			&candidate.ProfileDocumentID, &candidate.ProfileURL, &candidate.ProfileRetrievedAt,
		); err != nil {
			return nil, err
		}
		existing, found := byInstitution[candidate.InstitutionID]
		if !found || shouldReplacePSLECandidate(existing, candidate, profile.PreferIP) {
			byInstitution[candidate.InstitutionID] = candidate
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	candidates := make([]psleCandidate, 0, len(byInstitution))
	for _, candidate := range byInstitution {
		candidates = append(candidates, candidate)
	}
	return candidates, nil
}

func shouldReplacePSLECandidate(current, next psleCandidate, preferIP bool) bool {
	if preferIP {
		return next.Programme == "IP" && current.Programme != "IP"
	}
	return next.Programme == "PG3" && current.Programme != "PG3"
}

func selectPSLERecommendations(candidates []psleCandidate, profile PSLEPlanProfile) []PSLERecommendation {
	buckets := map[string][]psleCandidate{"reach": {}, "match": {}, "safe": {}}
	midpoint := float64(profile.ScoreLow+profile.ScoreHigh) / 2
	for _, candidate := range candidates {
		band := classifyPSLEBand(profile.ScoreLow, profile.ScoreHigh, candidate.CutoffHigh)
		buckets[band] = append(buckets[band], candidate)
	}
	for band := range buckets {
		sort.SliceStable(buckets[band], func(i, j int) bool {
			left := math.Abs(buckets[band][i].CutoffHigh - midpoint)
			right := math.Abs(buckets[band][j].CutoffHigh - midpoint)
			if left == right && buckets[band][i].Integrated != buckets[band][j].Integrated && profile.PreferIP {
				return buckets[band][i].Integrated
			}
			if left == right {
				return buckets[band][i].Name < buckets[band][j].Name
			}
			return left < right
		})
	}

	targets := map[string]int{"reach": 2, "match": 2, "safe": 2}
	if profile.Ambition == "more_reach" {
		targets = map[string]int{"reach": 3, "match": 2, "safe": 1}
	} else if profile.Ambition == "safer" {
		targets = map[string]int{"reach": 1, "match": 2, "safe": 3}
	}
	orderedBands := []string{"reach", "match", "safe"}
	selected := make([]PSLERecommendation, 0, 6)
	used := make(map[int64]bool)
	for _, band := range orderedBands {
		for _, candidate := range buckets[band] {
			if targets[band] == 0 {
				break
			}
			selected = append(selected, buildPSLERecommendation(candidate, band))
			used[candidate.InstitutionID] = true
			targets[band]--
		}
	}
	if len(selected) < 6 {
		for _, band := range orderedBands {
			for _, candidate := range buckets[band] {
				if len(selected) == 6 {
					break
				}
				if used[candidate.InstitutionID] {
					continue
				}
				selected = append(selected, buildPSLERecommendation(candidate, band))
				used[candidate.InstitutionID] = true
			}
		}
	}
	return selected
}

func classifyPSLEBand(scoreLow, scoreHigh int, cutoff float64) string {
	if cutoff <= float64(scoreLow)+0.5 {
		return "reach"
	}
	if cutoff <= float64(scoreHigh)+1 {
		return "match"
	}
	return "safe"
}

func buildPSLERecommendation(candidate psleCandidate, band string) PSLERecommendation {
	evidence := []PlanEvidence{{
		ID:             candidate.Slug + "-current-cutoff",
		Kind:           "cutoff",
		Label:          "current_cutoff",
		SourceDocument: candidate.CurrentDocumentID,
		URL:            candidate.CurrentURL,
		RetrievedAt:    candidate.CurrentRetrievedAt,
		Method:         "published_non_affiliated_psle_profile",
	}, {
		ID:             candidate.Slug + "-profile",
		Kind:           "school_profile",
		Label:          "school_profile",
		SourceDocument: candidate.ProfileDocumentID,
		URL:            candidate.ProfileURL,
		RetrievedAt:    candidate.ProfileRetrievedAt,
		Method:         "current_school_profile_snapshot",
	}}
	if candidate.HistoryDocumentID != nil && candidate.HistoryURL != nil && candidate.HistoryRetrievedAt != nil {
		evidence = append(evidence, PlanEvidence{
			ID:             candidate.Slug + "-cutoff-history",
			Kind:           "cutoff_history",
			Label:          "historical_cutoff",
			SourceDocument: *candidate.HistoryDocumentID,
			URL:            *candidate.HistoryURL,
			RetrievedAt:    *candidate.HistoryRetrievedAt,
			Method:         "two_year_historical_cutoff_trend",
		})
	}
	return PSLERecommendation{
		InstitutionID: candidate.InstitutionID,
		Slug:          candidate.Slug,
		Name:          candidate.Name,
		Band:          band,
		Programme:     candidate.Programme,
		CutoffLow:     candidate.CutoffLow,
		CutoffHigh:    candidate.CutoffHigh,
		AcademicYear:  candidate.AcademicYear,
		Trend:         classifyPSLETrend(candidate),
		Confidence:    classifyPSLEConfidence(candidate.HistoricalYears),
		PlanningArea:  candidate.PlanningArea,
		Gender:        candidate.Gender,
		Integrated:    candidate.Integrated,
		Evidence:      evidence,
	}
}

func classifyPSLETrend(candidate psleCandidate) string {
	if candidate.HistoricalAverage == nil || candidate.HistoricalYears == 0 {
		return "insufficient"
	}
	delta := candidate.CutoffHigh - *candidate.HistoricalAverage
	if delta <= -0.75 {
		return "harder"
	}
	if delta >= 0.75 {
		return "easier"
	}
	return "stable"
}

func classifyPSLEConfidence(historicalYears int) string {
	if historicalYears >= 2 {
		return "high"
	}
	if historicalYears == 1 {
		return "medium"
	}
	return "low"
}

func buildPSLERisks(recommendations []PSLERecommendation) []PlanRisk {
	risks := []PlanRisk{{
		Code:        "historical_cutoff_uncertainty",
		Severity:    "medium",
		Description: "Historical cutoffs describe past cohorts and are not calibrated admission probabilities.",
	}}
	for _, recommendation := range recommendations {
		if recommendation.Trend == "harder" {
			risks = append(risks, PlanRisk{
				Code:        "cutoff_tightening",
				Severity:    "medium",
				SchoolName:  recommendation.Name,
				Description: "The latest reference cutoff is more selective than the recent historical average.",
			})
			break
		}
	}
	return risks
}

func appendUnique(items []string, value string) []string {
	for _, item := range items {
		if item == value {
			return items
		}
	}
	return append(items, value)
}
