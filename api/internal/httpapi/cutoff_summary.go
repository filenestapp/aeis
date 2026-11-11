package httpapi

import (
	"context"
	"sort"
	"strings"
)

// CutoffSummary is the short, comparable admission reference shown on school
// cards: one academic year, one score scale, and at most three streams, each
// labelled so a parent never reads a bare number without its posting group.
type CutoffSummary struct {
	AcademicYear string        `json:"academicYear"`
	ScoreSystem  string        `json:"scoreSystem"`
	Items        []CutoffRange `json:"items"`
}

type CutoffRange struct {
	Stream string   `json:"stream"`
	Low    *float64 `json:"low,omitempty"`
	High   float64  `json:"high"`
}

const maxSummaryItems = 3

// summaryStages lists which admission stage describes entry into a school of
// the given level. Primary schools, polytechnics and universities have no
// single comparable cutoff, so they get no summary.
var summaryStages = map[string][]string{
	"secondary": {"secondary"},
	"jc":        {"jc"},
	"mixed":     {"secondary", "jc"},
}

var streamOrder = map[string]int{"IP": 0, "PG3": 1, "PG2": 2, "PG1": 3, "Science": 0, "Arts": 1}

func scoreScale(system string) string {
	if strings.HasPrefix(system, "PSLE_AL") {
		return "PSLE_AL"
	}
	return system
}

func summarizeCutoffs(level string, cutoffs []Cutoff) *CutoffSummary {
	for _, stage := range summaryStages[level] {
		if summary := summarizeStage(stage, cutoffs); summary != nil {
			return summary
		}
	}
	return nil
}

func summarizeStage(stage string, cutoffs []Cutoff) *CutoffSummary {
	year := ""
	for _, cutoff := range cutoffs {
		if cutoff.Stage == stage && cutoff.ScoreHigh != nil && cutoff.AcademicYear > year {
			year = cutoff.AcademicYear
		}
	}
	if year == "" {
		return nil
	}
	type candidate struct {
		cutoff     Cutoff
		affiliated bool
	}
	best := map[string]candidate{}
	scale := ""
	for _, cutoff := range cutoffs {
		if cutoff.Stage != stage || cutoff.AcademicYear != year || cutoff.ScoreHigh == nil || cutoff.Stream == "" {
			continue
		}
		system := scoreScale(cutoff.ScoreSystem)
		if scale == "" {
			scale = system
		}
		if system != scale {
			continue
		}
		next := candidate{cutoff: cutoff, affiliated: cutoff.Affiliation == "affiliated"}
		current, seen := best[cutoff.Stream]
		if !seen || better(next.cutoff, next.affiliated, current.cutoff, current.affiliated) {
			best[cutoff.Stream] = next
		}
	}
	if len(best) == 0 {
		return nil
	}
	streams := make([]string, 0, len(best))
	for stream := range best {
		streams = append(streams, stream)
	}
	sort.Slice(streams, func(i, j int) bool {
		left, leftKnown := streamOrder[streams[i]]
		right, rightKnown := streamOrder[streams[j]]
		if leftKnown != rightKnown {
			return leftKnown
		}
		if left != right {
			return left < right
		}
		return streams[i] < streams[j]
	})
	if len(streams) > maxSummaryItems {
		streams = streams[:maxSummaryItems]
	}
	summary := &CutoffSummary{AcademicYear: year, ScoreSystem: scale}
	for _, stream := range streams {
		cutoff := best[stream].cutoff
		summary.Items = append(summary.Items, CutoffRange{Stream: stream, Low: cutoff.ScoreLow, High: *cutoff.ScoreHigh})
	}
	return summary
}

// better prefers the general (non-affiliated) intake, then a full range over
// a single upper bound.
func better(next Cutoff, nextAffiliated bool, current Cutoff, currentAffiliated bool) bool {
	if nextAffiliated != currentAffiliated {
		return !nextAffiliated
	}
	return next.ScoreLow != nil && current.ScoreLow == nil
}

// cutoffSummaries loads admission records for many institutions in one query
// and summarizes them per school. Records stored on a profile alias target
// count for the alias too.
func (a *API) cutoffSummaries(ctx context.Context, schools []School, aliases []int64) (map[int64]*CutoffSummary, error) {
	ids := make([]int64, 0, len(schools)*2)
	for index, school := range schools {
		ids = append(ids, school.ID)
		if aliases[index] != 0 {
			ids = append(ids, aliases[index])
		}
	}
	rows, err := a.db.Query(ctx, `
		SELECT DISTINCT c.institution_id, c.academic_year, c.stage, c.stream, c.affiliation,
		       c.score_system, c.score_low, c.score_high
		FROM admission_cutoffs c
		WHERE c.institution_id = ANY($1) AND c.stage IN ('secondary', 'jc')`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byInstitution := map[int64][]Cutoff{}
	for rows.Next() {
		var institutionID int64
		var cutoff Cutoff
		if err := rows.Scan(&institutionID, &cutoff.AcademicYear, &cutoff.Stage, &cutoff.Stream,
			&cutoff.Affiliation, &cutoff.ScoreSystem, &cutoff.ScoreLow, &cutoff.ScoreHigh); err != nil {
			return nil, err
		}
		byInstitution[institutionID] = append(byInstitution[institutionID], cutoff)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	summaries := make(map[int64]*CutoffSummary, len(schools))
	for index, school := range schools {
		records := append([]Cutoff{}, byInstitution[school.ID]...)
		if aliases[index] != 0 {
			records = append(records, byInstitution[aliases[index]]...)
		}
		if summary := summarizeCutoffs(school.Level, records); summary != nil {
			summaries[school.ID] = summary
		}
	}
	return summaries, nil
}
