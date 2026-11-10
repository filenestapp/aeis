package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestProfileAliasID(t *testing.T) {
	if got := profileAliasID(map[string]any{"profileAliasOf": float64(270)}); got != 270 {
		t.Fatalf("profileAliasID(map) = %d, want 270", got)
	}
	if got := profileAliasID([]byte(`{"profileAliasOf": 260}`)); got != 260 {
		t.Fatalf("profileAliasID(json) = %d, want 260", got)
	}
	if got := profileAliasID(map[string]any{"profileAliasOf": "invalid"}); got != 0 {
		t.Fatalf("profileAliasID(invalid) = %d, want 0", got)
	}
}

func TestBoundedInt(t *testing.T) {
	tests := []struct {
		raw      string
		fallback int
		min      int
		max      int
		want     int
	}{
		{"", 24, 1, 100, 24},
		{"abc", 24, 1, 100, 24},
		{"0", 24, 1, 100, 24},
		{"50", 24, 1, 100, 50},
		{"500", 24, 1, 100, 100},
	}
	for _, test := range tests {
		if got := boundedInt(test.raw, test.fallback, test.min, test.max); got != test.want {
			t.Fatalf("boundedInt(%q) = %d, want %d", test.raw, got, test.want)
		}
	}
}

func TestCachePolicies(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})

	publicRequest := httptest.NewRequest(http.MethodGet, "/api/v1/schools", nil)
	publicResponse := httptest.NewRecorder()
	publicCache(handler).ServeHTTP(publicResponse, publicRequest)
	if got := publicResponse.Header().Get("Cache-Control"); got != "public, max-age=60, stale-while-revalidate=300" {
		t.Fatalf("public Cache-Control = %q", got)
	}

	privateRequest := httptest.NewRequest(http.MethodGet, "/api/v1/session", nil)
	privateResponse := httptest.NewRecorder()
	privateNoStore(handler).ServeHTTP(privateResponse, privateRequest)
	if got := privateResponse.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("private Cache-Control = %q", got)
	}
}
