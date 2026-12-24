package rag

import (
	"context"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestAsksAboutP1Registration(t *testing.T) {
	for _, query := range []string{
		"2027 年 P1 报名有什么变化？", "P1报名阶段", "小一抽签怎么算距离", "2C 阶段还有多少学额",
		"What changes for P1 registration in 2027?", "Primary 1 balloting within 1km", "Which schools use the Two-Track Scheme?", "双轨制是什么",
	} {
		if !asksAboutP1Registration(query) {
			t.Errorf("not recognised as a P1 registration question: %q", query)
		}
	}
	for _, query := range []string{"P1 数学大纲包含什么", "AEIS 英语要准备什么？", "PSLE cut-off points", "Secondary school registration"} {
		if asksAboutP1Registration(query) {
			t.Errorf("wrongly recognised as a P1 registration question: %q", query)
		}
	}
}

func TestLabelEvidenceNamesYearAndRules(t *testing.T) {
	before := time.Date(2026, 8, 19, 0, 0, 0, 0, time.UTC)
	after := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	page := "https://www.moe.gov.sg/primary/p1-registration/distance"
	cases := map[string]struct {
		item      Evidence
		year      int
		published string
		rules     string
	}{
		"past figures":           {Evidence{Metadata: map[string]any{"domain": "p1_registration", "academicYear": float64(2025)}}, 2025, "", RulesBefore2027},
		"figures from 2027":      {Evidence{Metadata: map[string]any{"domain": "p1_registration", "academicYear": float64(2027)}}, 2027, "", RulesFrom2027},
		"page collected before":  {Evidence{SourceURL: page, RetrievedAt: &before}, 0, "", RulesBefore2027},
		"page collected after":   {Evidence{SourceURL: page, RetrievedAt: &after}, 0, "", RulesCheckYear},
		"page about new rules":   {Evidence{SourceURL: page, RetrievedAt: &after, Excerpt: "Schools under the Two-Track Scheme"}, 0, "", RulesFrom2027},
		"notice above old rules": {Evidence{SourceURL: page, RetrievedAt: &after, Excerpt: "MOE will be making changes to the P1 Registration Framework starting from the 2027 P1 Registration Exercise (for children starting P1 in 2028)."}, 0, "", RulesBefore2027},
		"old reply, new crawl":   {Evidence{SourceType: "knowledge_document", Title: "P1 registration", SourceURL: "https://www.moe.gov.sg/news/parliamentary-replies/20230223-p1-registration", RetrievedAt: &after}, 0, "2023-02-23", RulesBefore2027},
		"old news by topic":      {Evidence{SourceType: "knowledge_document", SourceURL: "https://www.moe.gov.sg/news/press-releases/20210909-more-places", Excerpt: "40 places in Phase 2C", RetrievedAt: &after}, 0, "2021-09-09", RulesBefore2027},
		"cut-off, text year":     {Evidence{Metadata: map[string]any{"domain": "admission_cutoff", "academicYear": "2025"}}, 2025, "", ""},
		"unrelated MOE document": {Evidence{SourceType: "knowledge_document", SourceURL: "https://www.moe.gov.sg/secondary/dsa", RetrievedAt: &before}, 0, "", ""},
	}
	for name, test := range cases {
		item := test.item
		labelEvidence(&item)
		if item.Year != test.year || item.PublishedOn != test.published || item.Rules != test.rules {
			t.Errorf("%s: year %d, published %q, rules %q", name, item.Year, item.PublishedOn, item.Rules)
		}
	}
}

func TestP1QuestionsAlwaysCiteTheNewRulesFirst(t *testing.T) {
	old := make([]Evidence, 8)
	for index := range old {
		old[index] = Evidence{ID: "old", Title: "Old", Metadata: map[string]any{"domain": "p1_registration", "academicYear": float64(2025)}}
	}
	for _, locale := range []string{"zh-SG", "en-SG"} {
		result := withP1Rules("P1 报名", locale, append([]Evidence(nil), old...), 8)
		if len(result) != 8 || result[0].SourceURL != p1PressReleaseURL || result[1].SourceURL != p1SchoolListURL {
			t.Fatalf("%s: rules are not first: %+v", locale, result)
		}
		if result[0].ID != "S1" || result[7].ID != "S8" || result[2].Rules != RulesBefore2027 {
			t.Fatalf("%s: IDs or labels are wrong", locale)
		}
		for _, item := range result[:2] {
			if item.SourceLocale != locale || item.Rules != RulesFrom2027 || item.PublishedOn != "2026-09-10" || trimExcerpt(item.Excerpt) != item.Excerpt {
				t.Fatalf("%s: rule evidence = %+v", locale, item)
			}
		}
	}
	if result := withP1Rules("P1 registration", "en-SG", nil, 8); len(result) != 2 {
		t.Fatalf("an empty index returned %d sources, want the 2 rule sources", len(result))
	}
	// A school question that surfaced old P1 figures needs the context as well.
	if result := withP1Rules("Ai Tong School", "en-SG", append([]Evidence(nil), old[:1]...), 8); len(result) != 3 || result[0].Title != "Old" || result[0].ID != "S1" || result[2].Rules != RulesFrom2027 {
		t.Fatalf("old P1 figures came without the new rules after them: %+v", result)
	}
	unrelated := withP1Rules("AEIS", "en-SG", []Evidence{{ID: "S1", Title: "AEIS"}}, 8)
	if len(unrelated) != 1 || unrelated[0].Title != "AEIS" {
		t.Fatalf("unrelated question changed: %+v", unrelated)
	}
}

func TestAnswerPromptCarriesYearLabels(t *testing.T) {
	var sent string
	service := NewService(Config{
		ChatModel: "test-chat", ChatEndpoint: "https://chat.test/v1/chat/completions", ChatAPIKey: "key",
		HTTPClient: &http.Client{Transport: roundTripperFunc(func(request *http.Request) (*http.Response, error) {
			body, _ := io.ReadAll(request.Body)
			sent = string(body)
			return &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"application/json"}},
				Body: io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"{\"answer\":\"60 [S1]\",\"sources\":[\"S1\"]}"}}]}`))}, nil
		})},
	})
	evidence := withP1Rules("P1 registration 2027", "en-SG", []Evidence{{Title: "Old", Metadata: map[string]any{"domain": "p1_registration", "academicYear": float64(2025)}}}, 8)
	payload, err := service.generateAnswer(context.Background(), "P1 registration 2027", "en-SG", evidence)
	if err != nil || !validAnswer(payload, evidence) {
		t.Fatalf("answer = %+v, error = %v", payload, err)
	}
	for _, want := range []string{"new rules, from the 2027 registration exercise", "data year: 2025", "OLD rules, registration exercises up to 2026 only", "published: 2026-09-10"} {
		if !strings.Contains(sent, want) {
			t.Errorf("prompt lacks %q", want)
		}
	}
}

// The website and the assistant must not drift apart on the same MOE facts.
func TestP1RuleFactsMatchTheWebsite(t *testing.T) {
	raw, err := os.ReadFile("../../../web/src/lib/p1-rule-change-facts.ts")
	if err != nil {
		t.Fatalf("read website facts: %v", err)
	}
	source := string(raw)
	for _, want := range []string{p1PressReleaseURL, p1SchoolListURL, `announcedOn: "` + p1RulesAnnounced.Format(time.DateOnly) + `"`,
		"exerciseYear: 2027", "entryYear: 2028", "reserved2C: { before: 40, after: 60 }", "reserved2B: 20", "smallIntakeBelow: 180", "twoTrackDistanceKm: 2,"} {
		if !strings.Contains(source, want) {
			t.Errorf("website facts lack %q", want)
		}
	}
	list := regexp.MustCompile(`(?s)twoTrackSchools = \[(.*?)\]`).FindStringSubmatch(source)
	if list == nil {
		t.Fatal("website school list not found")
	}
	names := []string{}
	for _, match := range regexp.MustCompile(`"([^"]+)"`).FindAllStringSubmatch(list[1], -1) {
		names = append(names, match[1])
	}
	if strings.Join(names, "|") != strings.Join(p1TwoTrackSchools, "|") {
		t.Fatalf("school lists differ: %v", names)
	}
}
