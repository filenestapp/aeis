package onemap

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
)

func TestClientRefreshesTokenAfterOneMapTokenError(t *testing.T) {
	var tokenRequests atomic.Int32
	var searchRequests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/auth/post/getToken":
			tokenRequests.Add(1)
			var body map[string]string
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body["email"] != "test@example.com" || body["password"] != "secret" {
				t.Fatalf("unexpected token request body: %#v", body)
			}
			_ = json.NewEncoder(w).Encode(map[string]string{"access_token": "token-" + string(rune('0'+tokenRequests.Load())), "expiry_timestamp": "4102444800"})
		case "/api/common/elastic/search":
			searchRequests.Add(1)
			if searchRequests.Load() == 1 {
				_ = json.NewEncoder(w).Encode(map[string]any{"error": "Authentication token expired", "results": []any{}})
				return
			}
			if got := r.Header.Get("Authorization"); got != "token-2" {
				t.Fatalf("retry Authorization = %q, want token-2", got)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"found": 1, "results": []map[string]string{{"SEARCHVAL": "SCHOOL"}}})
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	client := NewClient(Config{BaseURL: server.URL, Email: "test@example.com", Password: "secret"})
	payload, err := client.JSON(context.Background(), "/api/common/elastic/search", url.Values{"searchVal": []string{"school"}})
	if err != nil {
		t.Fatalf("JSON() error = %v", err)
	}
	if payload.(map[string]any)["found"] != float64(1) {
		t.Fatalf("payload = %#v", payload)
	}
	if tokenRequests.Load() != 2 || searchRequests.Load() != 2 {
		t.Fatalf("token requests = %d, search requests = %d, want 2 and 2", tokenRequests.Load(), searchRequests.Load())
	}
}

func TestClientDoesNotExposeCredentialsWhenNotConfigured(t *testing.T) {
	client := NewClient(Config{BaseURL: "https://example.invalid"})
	_, err := client.JSON(context.Background(), "/api/common/elastic/search", nil)
	if err == nil {
		t.Fatal("JSON() error = nil, want missing credential error")
	}
	if got := ErrorStatus(err); got != http.StatusServiceUnavailable {
		t.Fatalf("ErrorStatus() = %d, want %d", got, http.StatusServiceUnavailable)
	}
	if strings.Contains(ErrorMessage(err), "example.invalid") {
		t.Fatalf("error leaked upstream configuration: %v", err)
	}
}
