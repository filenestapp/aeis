package httpapi

import (
	"regexp"
	"strings"
)

// Localized input vocabulary for the deterministic PSLE steering parser.
var scoreRangePattern = regexp.MustCompile(`(?i)(?:al|估分|分数)?\s*(\d{1,2})\s*(?:-|–|—|到|至|~)\s*(\d{1,2})`)

var steeringVocabulary = map[string][]string{
	"travel":                {"通勤", "分钟"},
	"coed_only":             {"不要单性别", "只要混校", "co-ed only"},
	"single_gender_allowed": {"可以单性别", "接受单性别"},
	"avoid_ip":              {"不要直通车", "不要 ip", "avoid ip"},
	"prefer_ip":             {"优先 ip", "优先ip", "直通车", "prefer ip"},
	"more_reach":            {"再冲", "激进", "more ambitious"},
	"safer":                 {"更保守", "稳一点", "safer"},
}

func matchesSteering(message, intent string) bool {
	for _, phrase := range steeringVocabulary[intent] {
		if strings.Contains(message, phrase) {
			return true
		}
	}
	return false
}
