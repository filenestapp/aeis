package family

import (
	"strings"
	"testing"
	"time"
)

func window(opensIn time.Duration, now time.Time) P1Window {
	return P1Window{Year: 2027, Phase: "2A", OpensAt: now.Add(opensIn), ClosesAt: now.Add(opensIn + 24*time.Hour)}
}

func TestReminderLeadPicksTheNearestDueReminder(t *testing.T) {
	now := time.Date(2027, 7, 1, 9, 0, 0, 0, singapore)
	cases := []struct {
		opensIn time.Duration
		lead    time.Duration
		due     bool
	}{
		{8 * 24 * time.Hour, 0, false},
		{7 * 24 * time.Hour, 7 * 24 * time.Hour, true},
		{3 * 24 * time.Hour, 7 * 24 * time.Hour, true},
		{20 * time.Hour, 24 * time.Hour, true},
		{-time.Hour, 0, false},
	}
	for _, item := range cases {
		lead, due := reminderLead(window(item.opensIn, now), now)
		if lead != item.lead || due != item.due {
			t.Fatalf("opens in %s: got (%s, %v), want (%s, %v)", item.opensIn, lead, due, item.lead, item.due)
		}
	}
}

func TestReminderDedupeKeySeparatesLeads(t *testing.T) {
	now := time.Now()
	w := window(time.Hour, now)
	if reminderDedupeKey(w, 7*24*time.Hour) == reminderDedupeKey(w, 24*time.Hour) {
		t.Fatal("7-day and 1-day reminders share a dedupe key")
	}
	if got := reminderDedupeKey(w, 24*time.Hour); got != "p1-window:2027:2A:1d" {
		t.Fatalf("dedupe key = %q", got)
	}
}

func TestAdmissionReminderMessageListsSchoolsAndDates(t *testing.T) {
	w := P1Window{Year: 2027, Phase: "2C", OpensAt: time.Date(2027, 7, 28, 1, 0, 0, 0, time.UTC), ClosesAt: time.Date(2027, 7, 30, 8, 30, 0, 0, time.UTC)}
	schools := []FollowedSchool{{Slug: "ai-tong", Name: "Ai Tong School"}, {Slug: "a&b", Name: "<Script> School"}}
	subject, text, body := admissionReminderMessage(w, 24*time.Hour, schools, "zh-SG", "https://bestschool.sg/")
	if subject != "P1 报名第 2C 阶段明天开始" {
		t.Fatalf("subject = %q", subject)
	}
	for _, want := range []string{"2028 年入学", "7月28日（周三）09:00", "7月30日（周五）16:30", "https://bestschool.sg/zh-SG/schools/ai-tong", "/zh-SG/guides/p1-registration"} {
		if !strings.Contains(text, want) {
			t.Fatalf("text missing %q:\n%s", want, text)
		}
	}
	if strings.Contains(body, "<Script>") || !strings.Contains(body, "&lt;Script&gt;") {
		t.Fatalf("html body does not escape school names: %s", body)
	}
	subject, text, _ = admissionReminderMessage(w, 7*24*time.Hour, schools[:1], "en-SG", "https://bestschool.sg")
	if subject != "P1 registration Phase 2C opens in 7 days" || !strings.Contains(text, "/en-SG/schools/ai-tong") {
		t.Fatalf("english message = %q / %q", subject, text)
	}
}
