package httpapi

import (
	"testing"
	"time"
)

func TestResolvePlanTargetUsesStableIdentityAndUnambiguousPrefix(t *testing.T) {
	schools := []PSLETargetMatch{{Name: "Hwa Chong Institution", Slug: "hwa-chong-institution"}, {Name: "Anglo-Chinese School (Independent)", Slug: "acs-independent"}, {Name: "Anglo-Chinese School (Barker Road)", Slug: "acs-barker"}}
	for _, test := range []struct {
		name         string
		profile      PSLEPlanProfile
		status, slug string
	}{
		{"short name", PSLEPlanProfile{TargetSchool: "Hwa Chong"}, "no_cutoff", "hwa-chong-institution"},
		{"normalized name", PSLEPlanProfile{TargetSchool: " HWA-CHONG Institution "}, "no_cutoff", "hwa-chong-institution"},
		{"ambiguous prefix", PSLEPlanProfile{TargetSchool: "Anglo-Chinese"}, "ambiguous", ""},
		{"stable selection", PSLEPlanProfile{TargetSchool: "Anglo-Chinese", TargetSchoolSlug: "acs-barker"}, "no_cutoff", "acs-barker"},
		{"invalid selected identity", PSLEPlanProfile{TargetSchool: "Hwa Chong", TargetSchoolSlug: "invalid"}, "unresolved", ""},
		{"no fuzzy guessing", PSLEPlanProfile{TargetSchool: "Chong"}, "unresolved", ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			got := resolvePlanTarget(test.profile, schools)
			if got.Status != test.status || got.Slug != test.slug {
				t.Fatalf("unexpected target: %+v", got)
			}
		})
	}
}

func TestLearningStrategyRequiresConsistentSubjectEvidence(t *testing.T) {
	gap := 1.0
	target := &PSLETargetAssessment{Gap: &gap}
	profile := PSLEPlanProfile{ScoreLow: 7, ScoreHigh: 7, SubjectALs: map[string]int{"english": 2, "mathematics": 2, "science": 2, "mother_tongue": 1}}
	strategy := buildPSLELearningStrategy(profile, target, time.Now())
	if strategy.EvidenceStatus != "consistent" || len(strategy.Scenarios) != 3 || *strategy.SubjectTotal != 7 {
		t.Fatalf("unexpected strategy: %+v", strategy)
	}
	for _, scenario := range strategy.Scenarios {
		if scenario.NextAL != 1 || scenario.RemainingGap != 0 {
			t.Fatal(scenario)
		}
	}
	profile.ScoreLow, profile.ScoreHigh = 8, 8
	strategy = buildPSLELearningStrategy(profile, target, time.Now())
	if strategy.EvidenceStatus != "conflict" || len(strategy.Scenarios) != 0 || strategy.Weeks[0].Actions[0].Code != "reconcile_results" {
		t.Fatal(strategy)
	}
	delete(profile.SubjectALs, "science")
	if got := buildPSLELearningStrategy(profile, target, time.Now()); got.KnownSubjects != 3 || len(got.Scenarios) != 0 {
		t.Fatal(got)
	}
}

func TestWeeklyActionsRespectBudgetAndDoNotInventScores(t *testing.T) {
	for _, budget := range []int{0, 30, 31, 90, 599, 600} {
		strategy := buildPSLELearningStrategy(PSLEPlanProfile{WeeklyStudyMinutes: budget}, nil, time.Date(2026, 9, 7, 20, 0, 0, 0, time.UTC))
		if len(strategy.Scenarios) != 0 || strategy.SubjectTotal != nil || strategy.Weeks[0].ReviewOn != "2026-09-15" {
			t.Fatal(strategy)
		}
		for _, week := range strategy.Weeks {
			total := 0
			for _, action := range week.Actions {
				total += action.Minutes
				if action.Minutes <= 0 {
					t.Fatal(action)
				}
			}
			if total != strategy.WeeklyMinutes {
				t.Fatalf("budget exceeded: %d vs %d", total, strategy.WeeklyMinutes)
			}
		}
	}
}

func TestPlanningTargetUsesOneALBufferWithScoreFloor(t *testing.T) {
	for _, test := range []struct {
		cutoff                  float64
		score                   int
		target, gap, historyGap float64
		position                string
	}{
		{6, 7, 5, 2, 1, "above_cutoff"}, {6, 6, 5, 1, 0, "at_cutoff"}, {6, 5, 5, 0, 0, "below_cutoff"}, {4, 4, 4, 0, 0, "at_cutoff"},
	} {
		assessment := &PSLETargetAssessment{CutoffHigh: &test.cutoff}
		applyTargetBuffer(assessment, test.score)
		if *assessment.PlanningTarget != test.target || *assessment.Gap != test.gap || *assessment.HistoricalGap != test.historyGap || assessment.CutoffPosition != test.position {
			t.Fatalf("unexpected buffered target: %+v", assessment)
		}
	}
	cutoff := 6.0
	unknown := &PSLETargetAssessment{CutoffHigh: &cutoff}
	applyTargetBuffer(unknown, 0)
	if unknown.Gap != nil || unknown.CutoffPosition != "" {
		t.Fatal("unknown estimate must not imply a gap or position")
	}
}

func TestSubjectRoutesReachBufferedTargetWithoutChangingUnknownScores(t *testing.T) {
	cutoff := 6.0
	target := &PSLETargetAssessment{CutoffHigh: &cutoff}
	applyTargetBuffer(target, 7)
	profile := PSLEPlanProfile{ScoreLow: 7, ScoreHigh: 7, SubjectALs: map[string]int{"english": 2, "mathematics": 2, "science": 2, "mother_tongue": 1}}
	strategy := buildPSLELearningStrategy(profile, target, time.Now())
	if len(strategy.Routes) != 3 {
		t.Fatal(strategy.Routes)
	}
	for _, route := range strategy.Routes {
		if len(route.Changes) != 2 || route.ProjectedTotal != 5 {
			t.Fatal(route)
		}
		for _, change := range route.Changes {
			if change.CurrentAL != 2 || change.NextAL != 1 {
				t.Fatal(change)
			}
		}
	}
}
