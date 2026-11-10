package family

import (
	"encoding/json"
	"testing"
	"time"
)

func TestDeferForQuietHours(t *testing.T) {
	quiet := json.RawMessage(`{"start":"22:00","end":"07:00","timezone":"Asia/Singapore"}`)
	now := time.Date(2026, time.August, 17, 14, 30, 0, 0, time.UTC)
	deferred, until := deferForQuietHours(now, "UTC", quiet)
	if !deferred {
		t.Fatal("expected overnight quiet hours to defer delivery")
	}
	want := time.Date(2026, time.August, 18, 7, 0, 0, 0, time.FixedZone("UTC+8", 8*60*60)).UTC()
	if !until.Equal(want) {
		t.Fatalf("quiet-hours deadline = %s, want %s", until, want)
	}
}

func TestDeferForQuietHoursNormalWindow(t *testing.T) {
	quiet := json.RawMessage(`{"start":"09:00","end":"17:00","timezone":"UTC"}`)
	inside, until := deferForQuietHours(time.Date(2026, time.August, 17, 10, 0, 0, 0, time.UTC), "UTC", quiet)
	if !inside {
		t.Fatal("expected normal quiet-hours window to defer delivery")
	}
	if !until.Equal(time.Date(2026, time.August, 17, 17, 0, 0, 0, time.UTC)) {
		t.Fatalf("quiet-hours deadline = %s", until)
	}
	outside, _ := deferForQuietHours(time.Date(2026, time.August, 17, 18, 0, 0, 0, time.UTC), "UTC", quiet)
	if outside {
		t.Fatal("did not expect delivery outside quiet hours to defer")
	}
}

func TestDeferForQuietHoursRejectsInvalidConfig(t *testing.T) {
	deferred, _ := deferForQuietHours(time.Now().UTC(), "UTC", json.RawMessage(`{"start":"bad","end":"07:00"}`))
	if deferred {
		t.Fatal("invalid quiet-hours configuration must not defer delivery")
	}
}
