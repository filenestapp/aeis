package family

import (
	"context"
	"fmt"
	"html"
	"log/slog"
	"net/url"
	"strings"
	"time"
)

// Reminder emails go out this long before a P1 registration phase opens.
var admissionReminderLeads = []time.Duration{7 * 24 * time.Hour, 24 * time.Hour}

var singapore = time.FixedZone("SGT", 8*60*60)

// P1Window is one P1 registration phase as published by the source.
type P1Window struct {
	Year     int
	Phase    string
	OpensAt  time.Time
	ClosesAt time.Time
}

// FollowedSchool is a school a reminder email lists.
type FollowedSchool struct {
	Slug string
	Name string
}

// reminderLead returns which lead time is due for a window at now: the
// shortest lead whose moment has passed while the phase has not opened.
// A window found late (for example right after a deploy) gets only the
// nearest reminder instead of both at once.
func reminderLead(window P1Window, now time.Time) (time.Duration, bool) {
	until := window.OpensAt.Sub(now)
	if until <= 0 {
		return 0, false
	}
	for index := len(admissionReminderLeads) - 1; index >= 0; index-- {
		lead := admissionReminderLeads[index]
		if until <= lead {
			return lead, true
		}
	}
	return 0, false
}

func reminderDedupeKey(window P1Window, lead time.Duration) string {
	return fmt.Sprintf("p1-window:%d:%s:%dd", window.Year, window.Phase, int(lead.Hours()/24))
}

func formatSingaporeDate(value time.Time, locale string) string {
	local := value.In(singapore)
	if locale == "en-SG" {
		return local.Format("Mon 2 Jan 2006, 15:04")
	}
	weekdays := []string{"周日", "周一", "周二", "周三", "周四", "周五", "周六"}
	return fmt.Sprintf("%d月%d日（%s）%02d:%02d", local.Month(), local.Day(), weekdays[local.Weekday()], local.Hour(), local.Minute())
}

// admissionReminderMessage renders the subject and bodies for one parent.
func admissionReminderMessage(window P1Window, lead time.Duration, schools []FollowedSchool, locale, siteURL string) (string, string, string) {
	days := int(lead.Hours() / 24)
	opens := formatSingaporeDate(window.OpensAt, locale)
	closes := formatSingaporeDate(window.ClosesAt, locale)
	base := strings.TrimRight(siteURL, "/")
	prefix := "/zh-SG"
	if locale == "en-SG" {
		prefix = "/en-SG"
	}
	guide := base + prefix + "/guides/p1-registration"
	var subject, intro, schoolHeading, guideLabel, footer string
	if locale == "en-SG" {
		when := fmt.Sprintf("in %d days", days)
		if days == 1 {
			when = "tomorrow"
		}
		subject = fmt.Sprintf("P1 registration Phase %s opens %s", window.Phase, when)
		intro = fmt.Sprintf("P1 registration Phase %s for %d opens %s and closes %s (Singapore time).", window.Phase, window.Year+1, opens, closes)
		schoolHeading = "Schools you follow:"
		guideLabel = "Check eligibility and what to prepare"
		footer = "You get this email because you follow these schools on bestschool.sg. Unfollow a school on its page to stop reminders for it."
	} else {
		when := fmt.Sprintf("%d 天后", days)
		if days == 1 {
			when = "明天"
		}
		subject = fmt.Sprintf("P1 报名第 %s 阶段%s开始", window.Phase, when)
		intro = fmt.Sprintf("%d 年入学的 P1 报名第 %s 阶段将于 %s 开始，%s 截止（新加坡时间）。", window.Year+1, window.Phase, opens, closes)
		schoolHeading = "你关注的学校："
		guideLabel = "查看报名资格和需要准备的材料"
		footer = "你收到这封邮件，是因为你在狮城升学指南关注了这些学校。在学校页面取消关注即可停止对应提醒。"
	}
	var text strings.Builder
	var body strings.Builder
	text.WriteString(intro + "\n\n" + schoolHeading + "\n")
	body.WriteString("<p>" + html.EscapeString(intro) + "</p><p>" + html.EscapeString(schoolHeading) + "</p><ul>")
	for _, school := range schools {
		link := base + prefix + "/schools/" + url.PathEscape(school.Slug)
		text.WriteString("- " + school.Name + " " + link + "\n")
		body.WriteString(`<li><a href="` + html.EscapeString(link) + `">` + html.EscapeString(school.Name) + "</a></li>")
	}
	text.WriteString("\n" + guideLabel + ": " + guide + "\n\n" + footer)
	body.WriteString(`</ul><p><a href="` + html.EscapeString(guide) + `">` + html.EscapeString(guideLabel) + "</a></p><p style=\"color:#666;font-size:12px\">" + html.EscapeString(footer) + "</p>")
	return subject, text.String(), body.String()
}

func (s *Service) upcomingP1Windows(ctx context.Context, now time.Time) ([]P1Window, error) {
	horizon := now.Add(admissionReminderLeads[0])
	rows, err := s.db.Query(ctx, `
		SELECT year, phase, opens_at, closes_at FROM (
			SELECT DISTINCT ON (w.year, w.phase) w.year, w.phase, w.opens_at, w.closes_at
			FROM p1_registration_windows w
			JOIN raw_documents d ON d.id = w.source_document_id
			ORDER BY w.year, w.phase, d.retrieved_at DESC, w.id DESC
		) latest
		WHERE opens_at > $1 AND opens_at <= $2
		ORDER BY opens_at`, now, horizon)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var windows []P1Window
	for rows.Next() {
		var window P1Window
		if err := rows.Scan(&window.Year, &window.Phase, &window.OpensAt, &window.ClosesAt); err != nil {
			return nil, err
		}
		windows = append(windows, window)
	}
	return windows, rows.Err()
}

type reminderRecipient struct {
	userID   string
	familyID string
	locale   string
	schools  []FollowedSchool
}

// primarySchoolFollowers groups followed primary schools by parent.
func (s *Service) primarySchoolFollowers(ctx context.Context) ([]reminderRecipient, error) {
	rows, err := s.db.Query(ctx, `
		SELECT f.user_id::text, f.family_id::text, COALESCE(fam.locale, 'zh-SG'), i.slug, i.canonical_name
		FROM school_follows f
		JOIN institutions i ON i.id = f.institution_id
		JOIN families fam ON fam.id = f.family_id
		WHERE i.level IN ('primary', 'mixed')
		ORDER BY f.user_id, f.family_id, i.canonical_name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var recipients []reminderRecipient
	for rows.Next() {
		var userID, familyID, locale string
		var school FollowedSchool
		if err := rows.Scan(&userID, &familyID, &locale, &school.Slug, &school.Name); err != nil {
			return nil, err
		}
		last := len(recipients) - 1
		if last >= 0 && recipients[last].userID == userID && recipients[last].familyID == familyID {
			recipients[last].schools = append(recipients[last].schools, school)
			continue
		}
		recipients = append(recipients, reminderRecipient{userID: userID, familyID: familyID, locale: locale, schools: []FollowedSchool{school}})
	}
	return recipients, rows.Err()
}

// QueueAdmissionReminders queues one email per parent for each P1 phase whose
// reminder is due at now. The dedupe key makes repeated runs harmless.
func (s *Service) QueueAdmissionReminders(ctx context.Context, now time.Time) (int, error) {
	windows, err := s.upcomingP1Windows(ctx, now)
	if err != nil || len(windows) == 0 {
		return 0, err
	}
	recipients, err := s.primarySchoolFollowers(ctx)
	if err != nil || len(recipients) == 0 {
		return 0, err
	}
	queued := 0
	for _, window := range windows {
		lead, due := reminderLead(window, now)
		if !due {
			continue
		}
		for _, recipient := range recipients {
			subject, text, body := admissionReminderMessage(window, lead, recipient.schools, recipient.locale, s.siteURL)
			_, created, err := s.QueueNotification(ctx, NotificationSpec{
				FamilyID:  recipient.familyID,
				UserID:    recipient.userID,
				EventType: notificationEventPlanDeadline,
				Channel:   "email",
				DedupeKey: reminderDedupeKey(window, lead),
				Subject:   subject,
				BodyText:  text,
				BodyHTML:  body,
			})
			if err != nil {
				slog.Warn("queue admission reminder", "error", err, "phase", window.Phase)
				continue
			}
			if created {
				queued++
			}
		}
	}
	return queued, nil
}

// RunAdmissionReminderWorker checks for due P1 reminders on every interval.
func (s *Service) RunAdmissionReminderWorker(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = time.Hour
	}
	run := func() {
		if count, err := s.QueueAdmissionReminders(ctx, time.Now()); err != nil {
			slog.Error("queue admission reminders", "error", err)
		} else if count > 0 {
			slog.Info("queued admission reminders", "count", count)
		}
	}
	run()
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			run()
		}
	}
}
