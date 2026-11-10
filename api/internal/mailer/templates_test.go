package mailer

import (
	"strings"
	"testing"
)

func TestRegistrationOTPProvidesReadableHTMLAndTextBodies(t *testing.T) {
	message := RegistrationOTP("https://example.test", "123456")

	if !strings.Contains(message.HTML, "123456") {
		t.Fatalf("HTML body does not include the OTP")
	}
	if !strings.Contains(message.Text, "123456") {
		t.Fatalf("text body does not include the OTP")
	}
	if !strings.Contains(message.Text, "https://example.test/register") {
		t.Fatalf("text body does not include the registration link")
	}
	if strings.Contains(message.Text, "<strong") || strings.Contains(message.Text, "<br") {
		t.Fatalf("text body contains HTML markup: %q", message.Text)
	}
	if !strings.Contains(message.HTML, "https://example.test/register") {
		t.Fatalf("HTML body does not include the registration link")
	}
}

func TestSignInChallengeEscapesTheButtonURL(t *testing.T) {
	message := SignInChallenge("https://example.test", "token&value")

	if !strings.Contains(message.HTML, "token&amp;value") {
		t.Fatalf("button URL was not HTML escaped")
	}
	if strings.Contains(message.Text, "<") {
		t.Fatalf("text body contains HTML markup: %q", message.Text)
	}
}
