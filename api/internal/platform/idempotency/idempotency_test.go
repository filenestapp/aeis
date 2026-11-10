package idempotency

import "testing"

func TestRequestHashIsStableAndSensitiveToPayload(t *testing.T) {
	first := RequestHash([]byte(`{"displayName":"A"}`))
	second := RequestHash([]byte(`{"displayName":"A"}`))
	different := RequestHash([]byte(`{"displayName":"B"}`))
	if first != second {
		t.Fatal("equal payloads produced different hashes")
	}
	if first == different {
		t.Fatal("different payloads produced the same hash")
	}
	if len(first) != 64 {
		t.Fatalf("hash length = %d, want 64", len(first))
	}
}
