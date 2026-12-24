package rag

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// MOE announced a revised P1 Registration Framework on 10 September 2026. It
// first applies to the 2027 registration exercise, for children entering P1 in
// 2028. Most collected material predates it, so P1 evidence is labelled with
// its year and the rules it describes, and questions about P1 registration
// always receive the announcement itself, whatever the index contains.
//
// The figures mirror web/src/lib/p1-rule-change-facts.ts; a test compares the
// two. Change them only together with their MOE source.
const (
	p1RulesFirstExercise = 2027

	p1PressReleaseURL = "https://www.moe.gov.sg/news/press-releases/20260910-enhancing-the-primary-one-registration-framework-for-greater-access-and-inclusivity"
	p1SchoolListURL   = "https://www.moe.gov.sg/media/newsroom/news/press/2026/b0d58e7a-5220-49b9-bc9c-a7f783a4f510.pdf"
)

var p1RulesAnnounced = time.Date(2026, time.September, 10, 0, 0, 0, 0, time.FixedZone("SGT", 8*60*60))

// Rules a piece of P1 registration evidence describes.
const (
	RulesBefore2027 = "before_2027"
	RulesFrom2027   = "from_2027"
	// RulesCheckYear marks MOE material published or collected after the
	// announcement that does not say which exercise it is about.
	RulesCheckYear = "check_year"
)

var p1TwoTrackSchools = []string{
	"Anglo-Chinese School (Junior)",
	"Anglo-Chinese School (Primary)",
	"CHIJ (Katong) Primary",
	"Methodist Girls' School (Primary)",
	"Nanyang Primary School",
	"Ngee Ann Primary School",
	"Pei Hwa Presbyterian Primary School",
	"Raffles Girls' Primary School",
	"Singapore Chinese Girls' Primary School",
	"St. Margaret's School (Primary)",
	"Tanjong Katong Primary School",
	"Tao Nan School",
}

var (
	newsDatePattern = regexp.MustCompile(`moe\.gov\.sg/news/[^/]+/(\d{8})-`)
	p1TopicPattern  = regexp.MustCompile(`(?i)\b(p1|primary (one|1)) registration\b|\bphase 2[abc]\b`)
	newRulesPattern = regexp.MustCompile(`(?i)two-track`)
	// MOE's standing pages still explain the old rules under this notice, so
	// a mention of 2027 alone does not mean the page describes the new ones.
	upcomingChangeNotice = regexp.MustCompile(`(?i)will be making changes to the p1 registration framework`)

	p1Question      = regexp.MustCompile(`(?i)\bp1\b|p1[^\x00-\x7f]|[^\x00-\x7f]p1|primary[ -]?(one|1)\b|小一|小学一年级|一年级`)
	registrationAsk = regexp.MustCompile(`(?i)regist|ballot|phase|vacanc|place|priorit|distance|\bkm\b|admission|enrol|volunteer|rule|change|202[678]|报名|注册|报读|抽签|阶段|学额|名额|距离|公里|优先|入学|录取|申请|义工|规则|新规|变化|改变|改革`)
	p1PhaseQuestion = regexp.MustCompile(`(?i)\bphase\s*2|2[abc]\s*(阶段|补充|supplementary|学额|名额)|第?\s*2[abc]\b|two[- ]track|双轨`)
)

// asksAboutP1Registration reports whether the P1 registration rules matter to
// a question. "P1 数学大纲" does not; "P1 报名" and "2C 阶段" do.
func asksAboutP1Registration(query string) bool {
	return p1PhaseQuestion.MatchString(query) || (p1Question.MatchString(query) && registrationAsk.MatchString(query))
}

// p1RuleEvidence is the announcement as cited evidence. The text is a summary
// in the reader's language and says so; the links go to MOE.
func p1RuleEvidence(locale string) []Evidence {
	schools := strings.Join(p1TwoTrackSchools, "; ")
	rules := Evidence{
		SourceType: "policy_summary", SourceID: "p1-rules-2027", SourceURL: p1PressReleaseURL,
		SourceLocale: "zh-SG",
		Title:        "MOE：2027 年起的 P1 报名新规则",
		Heading:      "按 MOE 2026 年 9 月 10 日新闻稿整理",
		Excerpt: "新规则从 2027 年的报名开始，适用于 2028 年读 P1 的孩子。2026 年及更早的报名（包括 2027 年读 P1 的孩子）用旧规则。" +
			"Phase 2C 保留学额由每校 40 个增至 60 个；P1 招生少于 180 人的学校仍为 40 个。Phase 2B 保留学额仍为 20 个。" +
			"Phase 2A 结束后的剩余学额仍按三分之一给 2B、三分之二给 2C。" +
			"12 所学校的 Phase 2C 改为双轨制，其他学校超额时仍是先公民后 PR，再按住家距离。" +
			"各阶段的报名资格不变。",
		Metadata: map[string]any{"domain": "p1_rules"},
	}
	tracks := Evidence{
		SourceType: "policy_summary", SourceID: "p1-two-track-2027", SourceURL: p1SchoolListURL,
		SourceLocale: "zh-SG",
		Title:        "MOE：Phase 2C 双轨制与 12 所学校名单",
		Heading:      "按 MOE 2026 年 9 月 10 日新闻稿及附录 A 整理",
		Excerpt: "从 2027 年的报名开始，这 12 所学校 Phase 2C 的全部学额平均分成两轨：住在 2 公里以内，和住在 2 公里以外。" +
			"每一轨内部不按距离排先后。先录取两轨的公民，某一轨超额时在该轨内抽签；剩余学额转给另一轨的公民，之后才轮到 PR。学额是单数时，多出的一个归 2 公里以内一轨。" +
			"学校：" + schools + "。",
		Metadata: map[string]any{"domain": "p1_rules"},
	}
	if locale == "en-SG" {
		rules.SourceLocale, tracks.SourceLocale = locale, locale
		rules.Title = "MOE: P1 registration rules from the 2027 exercise"
		rules.Heading = "Summary of MOE's press release of 10 September 2026"
		rules.Excerpt = "The new rules start with the 2027 registration exercise, for children entering P1 in 2028. Registration in 2026 or earlier, including for children entering P1 in 2027, used the old rules. " +
			"Places reserved for Phase 2C rise from 40 to 60 per school; schools with a P1 intake below 180 stay at 40. Phase 2B keeps 20 reserved places. " +
			"Places left after Phase 2A are still split one-third to 2B and two-thirds to 2C. " +
			"12 schools move to a Two-Track Scheme in Phase 2C. Elsewhere, an oversubscribed phase still ranks citizens before PRs, then home-school distance. " +
			"Eligibility for each phase does not change."
		tracks.Title = "MOE: Phase 2C Two-Track Scheme and the 12 schools"
		tracks.Heading = "Summary of MOE's press release of 10 September 2026 and its Annex A"
		tracks.Excerpt = "From the 2027 registration exercise, these 12 schools split all Phase 2C places equally between two tracks: children living within 2km and children living beyond 2km. " +
			"Distance gives no priority within a track. Citizens in both tracks are admitted first, with a ballot inside a track that is oversubscribed; places left go to citizens in the other track, and only then to PRs. An odd place goes to the within-2km track. " +
			"Schools: " + schools + "."
	}
	return []Evidence{rules, tracks}
}

// withP1Rules labels evidence and adds the 2027 rules when they matter: first
// for P1 registration questions, and last when another question merely turned
// up older P1 material.
// Citation IDs are assigned again because positions change.
func withP1Rules(query, locale string, evidence []Evidence, limit int) []Evidence {
	asked := asksAboutP1Registration(query)
	needed := asked
	for index := range evidence {
		labelEvidence(&evidence[index])
		needed = needed || evidence[index].Rules != ""
	}
	if !needed {
		return evidence
	}
	rules := p1RuleEvidence(locale)
	for index := range rules {
		labelEvidence(&rules[index])
	}
	if room := max(limit-len(rules), 0); len(evidence) > room {
		evidence = evidence[:room]
	}
	result := append(append([]Evidence{}, evidence...), rules...)
	if asked {
		result = append(rules, evidence...)
	}
	for index := range result {
		result[index].ID = fmt.Sprintf("S%d", index+1)
	}
	return result
}

// labelEvidence derives the year, publication date and P1 rules of a source
// from what is already stored, so existing chunks need no re-embedding.
func labelEvidence(item *Evidence) {
	domain, _ := item.Metadata["domain"].(string)
	if domain == "p1_rules" {
		item.PublishedOn = p1RulesAnnounced.Format(time.DateOnly)
		item.Rules = RulesFrom2027
		return
	}
	for _, key := range []string{"academicYear", "versionYear"} {
		if year := metadataYear(item.Metadata[key]); year > 0 {
			item.Year = year
			break
		}
	}
	var published time.Time
	if match := newsDatePattern.FindStringSubmatch(item.SourceURL); match != nil {
		if parsed, err := time.ParseInLocation("20060102", match[1], p1RulesAnnounced.Location()); err == nil {
			published = parsed
			item.PublishedOn = parsed.Format(time.DateOnly)
		}
	}
	text := item.Title + "\n" + item.Excerpt
	aboutP1 := domain == "p1_registration" || strings.Contains(item.SourceURL, "/p1-registration") ||
		(item.SourceType == "knowledge_document" && p1TopicPattern.MatchString(text))
	if !aboutP1 {
		return
	}
	seen := published
	if seen.IsZero() && item.RetrievedAt != nil {
		seen = *item.RetrievedAt
	}
	switch {
	case item.Year >= p1RulesFirstExercise:
		item.Rules = RulesFrom2027
	case item.Year > 0:
		item.Rules = RulesBefore2027
	case upcomingChangeNotice.MatchString(text), !seen.IsZero() && seen.Before(p1RulesAnnounced):
		item.Rules = RulesBefore2027
	case newRulesPattern.MatchString(text):
		item.Rules = RulesFrom2027
	default:
		item.Rules = RulesCheckYear
	}
}

func metadataYear(value any) int {
	switch typed := value.(type) {
	case float64:
		return int(typed)
	case int:
		return typed
	case string:
		if year, err := strconv.Atoi(strings.TrimSpace(typed)); err == nil && year > 1900 && year < 2200 {
			return year
		}
	}
	return 0
}

// evidenceDating describes a source's year to the answer model.
func evidenceDating(item Evidence) []string {
	lines := []string{}
	if item.Year > 0 {
		lines = append(lines, fmt.Sprintf("data year: %d", item.Year))
	}
	if item.PublishedOn != "" {
		lines = append(lines, "published: "+item.PublishedOn)
	} else if item.RetrievedAt != nil {
		lines = append(lines, "collected: "+item.RetrievedAt.Format(time.DateOnly))
	}
	switch item.Rules {
	case RulesFrom2027:
		lines = append(lines, "P1 rules: new rules, from the 2027 registration exercise (P1 in 2028)")
	case RulesBefore2027:
		lines = append(lines, "P1 rules: OLD rules, registration exercises up to 2026 only")
	case RulesCheckYear:
		lines = append(lines, "P1 rules: not stated which exercise this describes; do not assume it covers 2027")
	}
	return lines
}
