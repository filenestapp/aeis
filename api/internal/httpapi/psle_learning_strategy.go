package httpapi

import (
	"math"
	"sort"
	"time"
)

var psleSubjects = []string{"english", "mathematics", "science", "mother_tongue"}

type PSLESubjectScenario struct {
	Subject      string  `json:"subject"`
	CurrentAL    int     `json:"currentAL"`
	NextAL       int     `json:"nextAL"`
	RemainingGap float64 `json:"remainingGap"`
}

type PSLEStudyAction struct {
	Code    string `json:"code"`
	Minutes int    `json:"minutes"`
}

type PSLESubjectRoute struct {
	Changes        []PSLESubjectScenario `json:"changes"`
	ProjectedTotal int                   `json:"projectedTotal"`
}

type PSLEStudyWeek struct {
	Week     int               `json:"week"`
	ReviewOn string            `json:"reviewOn"`
	Actions  []PSLEStudyAction `json:"actions"`
}

type PSLELearningStrategy struct {
	EvidenceStatus string                `json:"evidenceStatus"`
	KnownSubjects  int                   `json:"knownSubjects"`
	SubjectTotal   *int                  `json:"subjectTotal,omitempty"`
	Scenarios      []PSLESubjectScenario `json:"scenarios"`
	Routes         []PSLESubjectRoute    `json:"routes"`
	WeeklyMinutes  int                   `json:"weeklyMinutes"`
	BudgetAssumed  bool                  `json:"budgetAssumed"`
	Weeks          []PSLEStudyWeek       `json:"weeks"`
}

// Subject scenarios describe arithmetic alternatives, not diagnosed weaknesses
// or promises that a particular AL improvement can be achieved in two weeks.
func buildPSLELearningStrategy(profile PSLEPlanProfile, target *PSLETargetAssessment, now time.Time) *PSLELearningStrategy {
	strategy := &PSLELearningStrategy{EvidenceStatus: "incomplete", Scenarios: []PSLESubjectScenario{}, Routes: []PSLESubjectRoute{}}
	total := 0
	for _, subject := range psleSubjects {
		if al := profile.SubjectALs[subject]; al >= 1 && al <= 8 {
			strategy.KnownSubjects++
			total += al
		}
	}
	if strategy.KnownSubjects == 4 {
		strategy.SubjectTotal = &total
		strategy.EvidenceStatus = "total_unknown"
		if profile.ScoreHigh > 0 {
			strategy.EvidenceStatus = "consistent"
			if total < profile.ScoreLow || total > profile.ScoreHigh {
				strategy.EvidenceStatus = "conflict"
			}
		}
	}
	if strategy.EvidenceStatus == "consistent" && target != nil && target.GenderFit != "incompatible" && target.Gap != nil && *target.Gap > 0 {
		if target.PlanningTarget != nil {
			strategy.Routes = subjectTargetRoutes(profile.SubjectALs, int(math.Floor(*target.PlanningTarget)))
		}
		for _, subject := range psleSubjects {
			al := profile.SubjectALs[subject]
			if al > 1 {
				strategy.Scenarios = append(strategy.Scenarios, PSLESubjectScenario{
					Subject: subject, CurrentAL: al, NextAL: al - 1, RemainingGap: math.Max(0, *target.Gap-1),
				})
			}
		}
	}
	strategy.WeeklyMinutes = profile.WeeklyStudyMinutes
	if strategy.WeeklyMinutes < 30 || strategy.WeeklyMinutes > 600 {
		strategy.WeeklyMinutes, strategy.BudgetAssumed = 90, true
	}
	baseline := "collect_results"
	if strategy.EvidenceStatus == "conflict" {
		baseline = "reconcile_results"
	}
	first := strategy.WeeklyMinutes / 3
	second := strategy.WeeklyMinutes * 4 / 9
	last := strategy.WeeklyMinutes - first - second
	// Calendar dates use Singapore time, not the server's local timezone.
	local := now.In(time.FixedZone("SGT", 8*60*60))
	strategy.Weeks = []PSLEStudyWeek{
		{Week: 1, ReviewOn: local.AddDate(0, 0, 7).Format("2006-01-02"), Actions: []PSLEStudyAction{{Code: baseline, Minutes: first}, {Code: "diagnose", Minutes: second}, {Code: "classify_errors", Minutes: last}}},
		{Week: 2, ReviewOn: local.AddDate(0, 0, 14).Format("2006-01-02"), Actions: []PSLEStudyAction{{Code: "targeted_practice", Minutes: second}, {Code: "explain_corrections", Minutes: first}, {Code: "retest", Minutes: last}}},
	}
	return strategy
}

// Show a small set of mathematically sufficient combinations. Ordering balances
// the largest AL change; it does not imply which subject is easier to improve.
func subjectTargetRoutes(subjects map[string]int, target int) []PSLESubjectRoute {
	routes := []PSLESubjectRoute{}
	var visit func(int, int, []PSLESubjectScenario)
	visit = func(index, sum int, changes []PSLESubjectScenario) {
		if index == len(psleSubjects) {
			if sum == target {
				routes = append(routes, PSLESubjectRoute{Changes: append([]PSLESubjectScenario{}, changes...), ProjectedTotal: sum})
			}
			return
		}
		subject := psleSubjects[index]
		current := subjects[subject]
		for next := current; next >= 1; next-- {
			if sum+next > target {
				continue
			}
			if next == current {
				visit(index+1, sum+next, changes)
			} else {
				visit(index+1, sum+next, append(changes, PSLESubjectScenario{Subject: subject, CurrentAL: current, NextAL: next}))
			}
		}
	}
	visit(0, 0, nil)
	maxChange := func(route PSLESubjectRoute) int {
		result := 0
		for _, change := range route.Changes {
			result = max(result, change.CurrentAL-change.NextAL)
		}
		return result
	}
	sort.SliceStable(routes, func(i, j int) bool { return maxChange(routes[i]) < maxChange(routes[j]) })
	if len(routes) > 3 {
		routes = routes[:3]
	}
	return routes
}
