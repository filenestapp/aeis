package mailer

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestResendSenderSendsTransactionalPayload(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.Header.Get("Authorization") != "Bearer test-key" {
			t.Fatalf("authorization header = %q", request.Header.Get("Authorization"))
		}
		body, _ := io.ReadAll(request.Body)
		var payload map[string]any
		if err := json.Unmarshal(body, &payload); err != nil {
			t.Fatal(err)
		}
		for key, value := range map[string]string{"to": "recipient@example.com", "subject": "Subject", "text": "plain text", "html": "<p>html</p>"} {
			if key == "to" {
				if !strings.Contains(string(body), value) {
					t.Fatalf("payload does not contain recipient %q: %s", value, body)
				}
				continue
			}
			if payload[key] != value {
				t.Fatalf("payload[%q] = %#v, want %q", key, payload[key], value)
			}
		}
		writer.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	sender, err := NewResendSender(ResendConfig{APIKey: "test-key", From: "noreply@example.com", APIURL: server.URL, Timeout: time.Second})
	if err != nil {
		t.Fatal(err)
	}
	if err := sender.Send(context.Background(), Message{To: "recipient@example.com", Subject: "Subject", Text: "plain text", HTML: "<p>html</p>"}); err != nil {
		t.Fatal(err)
	}
}
