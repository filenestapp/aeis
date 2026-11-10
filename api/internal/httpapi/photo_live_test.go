package httpapi

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"os"
	"testing"
)

// Opt in explicitly. This sends only a synthetic fixture to the configured model.
func TestPhotoLiveProvider(t *testing.T) {
	path := os.Getenv("TEST_PHOTO_LIVE_IMAGE")
	if path == "" {
		t.Skip("TEST_PHOTO_LIVE_IMAGE is not configured")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	mime, err := validateLearningPhoto(data)
	if err != nil {
		t.Fatal(err)
	}
	evaluator, ok := newConfiguredRubricEvaluator().(*modelRubricEvaluator)
	if !ok {
		t.Fatal("vision provider is not configured")
	}
	if capture := os.Getenv("TEST_PHOTO_LIVE_OUTPUT"); capture != "" {
		evaluator.client = &http.Client{Transport: photoCaptureTransport{path: capture}, Timeout: evaluator.client.Timeout}
	}
	result, err := evaluator.gradePhoto(context.Background(), data, mime, "mathematics", "p5", "en-SG")
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Items) != 2 || result.Status != "pending_review" {
		t.Fatalf("unexpected item count or status: %d %s", len(result.Items), result.Status)
	}
	if result.Items[0].Verdict != "incorrect" || result.Items[0].StudentAnswer != "62" || result.Items[0].SuggestedAnswer != "72" || result.Items[1].Verdict != "correct" {
		t.Fatalf("synthetic arithmetic verification failed: %#v", result.Items)
	}
	t.Log("Live provider recognised both answers, corrected 24 x 3 to 72, and retained provisional status")
}

// Capture only the response to a synthetic fixture for provider compatibility QA.
type photoCaptureTransport struct{ path string }

func (transport photoCaptureTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	response, err := http.DefaultTransport.RoundTrip(request)
	if err != nil {
		return nil, err
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, 2<<20))
	response.Body.Close()
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(transport.path, body, 0600); err != nil {
		return nil, err
	}
	response.Body = io.NopCloser(bytes.NewReader(body))
	return response, nil
}
