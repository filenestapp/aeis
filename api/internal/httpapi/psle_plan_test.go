package httpapi

import "testing"

func TestClassifyPSLEBand(t *testing.T) {
	tests := []struct {
		cutoff float64
		want   string
	}{
		{7, "reach"},
		{11, "match"},
		{16, "safe"},
	}
	for _, test := range tests {
		if got := classifyPSLEBand(8, 12, test.cutoff); got != test.want {
			t.Fatalf("classifyPSLEBand(8, 12, %.1f) = %q, want %q", test.cutoff, got, test.want)
		}
	}
}

func TestApplyPSLESteering(t *testing.T) {
	profile, applied := applyPSLESteering(PSLEPlanProfile{}, "估分 AL 10-14，不要单性别学校，再冲一点，优先 IP")
	if profile.ScoreLow != 10 || profile.ScoreHigh != 14 {
		t.Fatalf("unexpected score range: %d-%d", profile.ScoreLow, profile.ScoreHigh)
	}
	if !profile.CoedOnly || !profile.PreferIP || profile.Ambition != "more_reach" {
		t.Fatalf("unexpected profile: %+v", profile)
	}
	if len(applied) != 4 {
		t.Fatalf("expected four applied steering rules, got %v", applied)
	}
}

func TestValidatePSLEProfile(t *testing.T) {
	if err := validatePSLEProfile(PSLEPlanProfile{Stage: "p6", ScoreLow: 8, ScoreHigh: 12, Ambition: "balanced"}); err != nil {
		t.Fatalf("valid profile rejected: %v", err)
	}
	if err := validatePSLEProfile(PSLEPlanProfile{Stage: "p6", ScoreLow: 3, ScoreHigh: 12, Ambition: "balanced"}); err == nil {
		t.Fatal("expected invalid score range to be rejected")
	}
}
