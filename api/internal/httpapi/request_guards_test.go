package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

type fakeClock struct{ now time.Time }

func (c *fakeClock) Now() time.Time { return c.now }

func newTestLimiter(clock *fakeClock, perClientBurst, globalBurst int) *publicRateLimiter {
	limiter := newPublicRateLimiter(RateLimitConfig{
		PerClientPerMinute: 1,
		PerClientBurst:     perClientBurst,
		GlobalPerMinute:    60,
		GlobalBurst:        globalBurst,
	})
	limiter.now = clock.Now
	return limiter
}

func TestPublicRateLimiterPerClient(t *testing.T) {
	clock := &fakeClock{now: time.Date(2026, 11, 10, 0, 0, 0, 0, time.UTC)}
	limiter := newTestLimiter(clock, 2, 100)

	for i := range 2 {
		if ok, _ := limiter.allow("203.0.113.1"); !ok {
			t.Fatalf("request %d from client A was rejected inside its burst", i+1)
		}
	}
	ok, retryAfter := limiter.allow("203.0.113.1")
	if ok {
		t.Fatal("third request from client A was allowed beyond its burst")
	}
	if retryAfter <= 0 || retryAfter > time.Minute {
		t.Fatalf("retryAfter = %v, want within (0, 1m]", retryAfter)
	}
	if ok, _ := limiter.allow("203.0.113.2"); !ok {
		t.Fatal("client B was rejected because of client A's usage")
	}

	clock.now = clock.now.Add(time.Minute)
	if ok, _ := limiter.allow("203.0.113.1"); !ok {
		t.Fatal("client A was still rejected after its token refilled")
	}
}

func TestPublicRateLimiterGlobalCap(t *testing.T) {
	clock := &fakeClock{now: time.Date(2026, 11, 10, 0, 0, 0, 0, time.UTC)}
	limiter := newTestLimiter(clock, 5, 3)

	for _, client := range []string{"a", "b", "c"} {
		if ok, _ := limiter.allow(client); !ok {
			t.Fatalf("client %s was rejected inside the global burst", client)
		}
	}
	if ok, _ := limiter.allow("d"); ok {
		t.Fatal("a new client was allowed after the global cap was used up")
	}
}

func TestPublicRateLimiterRejectedRequestDoesNotSpendGlobalBudget(t *testing.T) {
	clock := &fakeClock{now: time.Date(2026, 11, 10, 0, 0, 0, 0, time.UTC)}
	limiter := newTestLimiter(clock, 1, 2)

	limiter.allow("a")
	for range 5 {
		limiter.allow("a")
	}
	if ok, _ := limiter.allow("b"); !ok {
		t.Fatal("rejected requests from client A consumed the global budget")
	}
}

func TestPublicRateLimitMiddleware(t *testing.T) {
	clock := &fakeClock{now: time.Date(2026, 11, 10, 0, 0, 0, 0, time.UTC)}
	limiter := newTestLimiter(clock, 1, 100)
	handler := limiter.middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))

	send := func() *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodPost, "/api/v1/ai/answers", nil)
		request.RemoteAddr = "198.51.100.7:51234"
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		return response
	}

	if got := send().Code; got != http.StatusNoContent {
		t.Fatalf("first request status = %d, want 204", got)
	}
	second := send()
	if second.Code != http.StatusTooManyRequests {
		t.Fatalf("second request status = %d, want 429", second.Code)
	}
	if second.Header().Get("Retry-After") == "" {
		t.Fatal("429 response has no Retry-After header")
	}
}

func TestClientKeyIgnoresPort(t *testing.T) {
	request := httptest.NewRequest(http.MethodPost, "/", nil)
	request.RemoteAddr = "198.51.100.7:51234"
	if got := clientKey(request); got != "198.51.100.7" {
		t.Fatalf("clientKey = %q, want 198.51.100.7", got)
	}
	request.RemoteAddr = "198.51.100.8"
	if got := clientKey(request); got != "198.51.100.8" {
		t.Fatalf("clientKey without port = %q, want 198.51.100.8", got)
	}
}

func TestRejectCrossSiteWrites(t *testing.T) {
	guard := rejectCrossSiteWrites([]string{"https://navigator.example.sg", "http://localhost:3000/"})
	handler := guard(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))

	tests := []struct {
		name          string
		method        string
		origin        string
		secFetchSite  string
		wantForbidden bool
	}{
		{"server-to-server write without browser headers", http.MethodPost, "", "", false},
		{"write from the site origin", http.MethodPost, "https://navigator.example.sg", "same-origin", false},
		{"write from configured local origin", http.MethodPatch, "http://localhost:3000", "", false},
		{"write from another origin", http.MethodPost, "https://evil.example", "", true},
		{"write from opaque origin", http.MethodDelete, "null", "", true},
		{"cross-site fetch metadata without origin", http.MethodPut, "", "cross-site", true},
		{"read from another origin", http.MethodGet, "https://evil.example", "cross-site", false},
		{"preflight from another origin", http.MethodOptions, "https://evil.example", "cross-site", false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(test.method, "/api/v1/plans", nil)
			if test.origin != "" {
				request.Header.Set("Origin", test.origin)
			}
			if test.secFetchSite != "" {
				request.Header.Set("Sec-Fetch-Site", test.secFetchSite)
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			forbidden := response.Code == http.StatusForbidden
			if forbidden != test.wantForbidden {
				t.Fatalf("status = %d, want forbidden=%v", response.Code, test.wantForbidden)
			}
		})
	}
}

func TestRejectCrossSiteWritesWithoutConfiguredOrigins(t *testing.T) {
	handler := rejectCrossSiteWrites(nil)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	request := httptest.NewRequest(http.MethodPost, "/api/v1/plans", nil)
	request.Header.Set("Origin", "https://evil.example")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403 when no origin is configured", response.Code)
	}
}
