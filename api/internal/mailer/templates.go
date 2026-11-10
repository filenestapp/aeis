package mailer

import (
	"fmt"
	"html"
	"regexp"
	"strings"
)

// SignInChallenge builds the transactional sign-in email. The link is the
// only sensitive value; it is never included in the subject or preheader.
func SignInChallenge(siteURL, token string) Message {
	link := strings.TrimRight(siteURL, "/") + "/auth/verify?token=" + token
	copy := signInCopy
	return authMessage(
		siteURL,
		copy.title,
		copy.intro,
		copy.buttonLabel,
		link,
		copy.notice,
		copy.footer,
	)
}

// RegistrationOTP builds the email verification email used before creating
// an account with a password.
func RegistrationOTP(siteURL, code string) Message {
	copy := registrationCopy
	return authMessage(
		siteURL,
		copy.title,
		copy.intro,
		copy.buttonLabel,
		strings.TrimRight(siteURL, "/")+"/register",
		fmt.Sprintf(copy.notice, html.EscapeString(code)),
		copy.footer,
	)
}

func authMessage(siteURL, title, intro, buttonLabel, buttonURL, notice, footer string) Message {
	title = strings.TrimSpace(title)
	intro = strings.TrimSpace(intro)
	buttonLabel = strings.TrimSpace(buttonLabel)
	plainButtonURL := strings.TrimSpace(buttonURL)
	buttonURL = html.EscapeString(plainButtonURL)
	siteURL = html.EscapeString(strings.TrimRight(siteURL, "/"))
	notice = strings.TrimSpace(notice)
	footer = strings.TrimSpace(footer)
	noticeText := html.UnescapeString(strings.TrimSpace(strings.NewReplacer("<br>", "\n", "<br/>", "\n", "<br />", "\n").Replace(regexp.MustCompile(`<[^>]*>`).ReplaceAllString(notice, ""))))
	htmlBody := fmt.Sprintf(`<!doctype html>
<html lang="zh-SG"><body style="margin:0;background:#fcfaf5;color:#1f2924;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;color:transparent;">%s · %s</div>
<table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background:#fcfaf5;padding:32px 12px;"><tr><td align="center">
<table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffefb;border:1px solid #e5e1d8;border-radius:18px;overflow:hidden;">
<tr><td style="padding:26px 30px 20px;border-bottom:1px solid #ebe8e1;"><table role="presentation" width="100%%"><tr><td style="color:#173e32;font-family:Georgia,'Songti SC',serif;font-size:21px;font-weight:700;">%s</td><td align="right" style="color:#68716c;font-size:12px;">升学规划</td></tr></table></td></tr>
<tr><td style="padding:34px 30px 12px;"><h1 style="margin:0;color:#173e32;font-family:Georgia,'Songti SC',serif;font-size:28px;line-height:1.25;">%s</h1><p style="margin:16px 0 0;color:#68716c;font-size:15px;line-height:1.8;">%s</p></td></tr>
<tr><td style="padding:10px 30px 26px;"><div style="padding:16px 18px;border-radius:12px;background:#eaf3ed;color:#426158;font-size:14px;line-height:1.7;">%s</div></td></tr>
<tr><td style="padding:0 30px 30px;"><a href="%s" style="display:inline-block;padding:13px 22px;border-radius:9px;background:#df4b21;color:#fff;text-decoration:none;font-size:15px;font-weight:700;">%s</a></td></tr>
<tr><td style="padding:20px 30px;border-top:1px solid #ebe8e1;color:#68716c;font-size:12px;line-height:1.7;">%s<br>%s</td></tr>
</table><p style="max-width:560px;margin:16px auto 0;color:#8a928e;font-size:11px;line-height:1.6;">%s<br><a href="%s" style="color:#08634e;text-decoration:none;">访问 %s</a></p>
</td></tr></table></body></html>`, brandName, title, brandName, title, html.EscapeString(intro), notice, buttonURL, html.EscapeString(buttonLabel), html.EscapeString(noticeText), html.EscapeString(footer), brandName, siteURL, brandName)
	textBody := fmt.Sprintf("%s\n\n%s\n\n%s\n\n%s\n\n%s\n%s: %s", brandName, title, intro, noticeText, footer, buttonLabel, plainButtonURL)
	return Message{Subject: title + "｜" + brandName, Text: textBody, HTML: htmlBody}
}
