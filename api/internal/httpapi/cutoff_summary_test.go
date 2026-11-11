package httpapi

import "testing"

func score(value float64) *float64 { return &value }

func TestSummarizeCutoffsLabelsEachPostingGroup(t *testing.T) {
	cutoffs := []Cutoff{
		{AcademicYear: "2025", Stage: "secondary", Stream: "O-LEVEL", ScoreSystem: "PSLE_AL", ScoreHigh: score(20)},
		{AcademicYear: "2026", Stage: "secondary", Stream: "PG1", Affiliation: "affiliated", ScoreSystem: "PSLE_AL_OR_PROFILE", ScoreLow: score(25), ScoreHigh: score(28)},
		{AcademicYear: "2026", Stage: "secondary", Stream: "PG1", Affiliation: "non-affiliated", ScoreSystem: "PSLE_AL_OR_PROFILE", ScoreLow: score(25), ScoreHigh: score(26)},
		{AcademicYear: "2026", Stage: "secondary", Stream: "PG2", ScoreSystem: "PSLE_AL", ScoreHigh: score(25)},
		{AcademicYear: "2026", Stage: "secondary", Stream: "PG2", Affiliation: "non-affiliated", ScoreSystem: "PSLE_AL_OR_PROFILE", ScoreLow: score(21), ScoreHigh: score(21)},
		{AcademicYear: "2026", Stage: "secondary", Stream: "PG3", Affiliation: "non-affiliated", ScoreSystem: "PSLE_AL_OR_PROFILE", ScoreLow: score(6), ScoreHigh: score(9)},
	}
	summary := summarizeCutoffs("secondary", cutoffs)
	if summary == nil || summary.AcademicYear != "2026" || summary.ScoreSystem != "PSLE_AL" {
		t.Fatalf("summary = %+v", summary)
	}
	want := []struct {
		stream    string
		low, high float64
	}{{"PG3", 6, 9}, {"PG2", 21, 21}, {"PG1", 25, 26}}
	if len(summary.Items) != len(want) {
		t.Fatalf("items = %+v", summary.Items)
	}
	for index, item := range summary.Items {
		if item.Stream != want[index].stream || item.Low == nil || *item.Low != want[index].low || item.High != want[index].high {
			t.Fatalf("item %d = %+v, want %+v", index, item, want[index])
		}
	}
}

func TestSummarizeCutoffsSkipsLevelsWithoutComparableEntryScore(t *testing.T) {
	cutoffs := []Cutoff{{AcademicYear: "2026", Stage: "secondary", Stream: "PG3", ScoreSystem: "PSLE_AL", ScoreHigh: score(22)}}
	if summary := summarizeCutoffs("primary", cutoffs); summary != nil {
		t.Fatalf("primary school got a secondary cutoff summary: %+v", summary)
	}
}

func TestSummarizeCutoffsUsesJCScoresForJuniorColleges(t *testing.T) {
	cutoffs := []Cutoff{
		{AcademicYear: "2025", Stage: "jc", Stream: "Arts", ScoreSystem: "L1R5", ScoreHigh: score(9)},
		{AcademicYear: "2025", Stage: "jc", Stream: "Science", ScoreSystem: "L1R5", ScoreHigh: score(8)},
	}
	summary := summarizeCutoffs("jc", cutoffs)
	if summary == nil || summary.ScoreSystem != "L1R5" || summary.Items[0].Stream != "Science" || summary.Items[0].Low != nil {
		t.Fatalf("summary = %+v", summary)
	}
}
