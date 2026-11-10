package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestEvaluateRubricProposalRemainsReviewRequired(t *testing.T) {
	proposal := evaluateRubricProposal(
		[]byte(`{"value":"I estimate first and multiply back to check."}`),
		[]byte(`{"criteria":["identifies an operation or estimate check","explains why the check tests reasonableness"]}`),
		2,
		"math-p6-reasoning-v1",
	)
	if proposal.Source != "heuristic_rubric_proposal" || proposal.Score != 1 || proposal.MaxScore != 2 {
		t.Fatalf("unexpected rubric proposal: %#v", proposal)
	}
	if len(proposal.Criteria) != 2 || proposal.Criteria[0].Status != "met" || proposal.Criteria[1].Status == "met" {
		t.Fatalf("unexpected rubric criteria: %#v", proposal.Criteria)
	}
	if proposal.Confidence <= 0 || proposal.Confidence >= 0.8 || proposal.MasteryEligible || !proposal.ReviewRequired {
		t.Fatalf("unsafe rubric confidence policy: %#v", proposal)
	}
	encoded, err := json.Marshal(proposal)
	if err != nil || len(encoded) == 0 {
		t.Fatalf("proposal should serialize: %v", err)
	}
}

func TestModelRubricEvaluatorNormalizesProviderOutput(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Authorization"); got != "Bearer test-key" {
			t.Fatalf("authorization header = %q", got)
		}
		var request rubricModelRequest
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil || !request.Stream {
			t.Fatalf("expected streaming rubric request: err=%v request=%#v", err, request)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		proposalJSON := `{"score":99,"confidence":0.99,"criteria":[{"id":"method","criterion":"Shows the method","score":2,"maxScore":1,"status":"met","evidence":"The answer shows the method."},{"id":"check","criterion":"Checks the result","score":1,"maxScore":1,"status":"met","evidence":"The answer checks the result."}],"feedback":"Good work."}`
		flusher, ok := w.(http.Flusher)
		if !ok {
			t.Fatal("test server does not support streaming")
		}
		for _, part := range []string{proposalJSON[:len(proposalJSON)/2], proposalJSON[len(proposalJSON)/2:]} {
			chunk := map[string]any{"choices": []any{map[string]any{"delta": map[string]string{"content": part}}}}
			encoded, _ := json.Marshal(chunk)
			_, _ = fmt.Fprintf(w, "data: %s\n\n", encoded)
			flusher.Flush()
		}
		_, _ = fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer server.Close()

	evaluator := &modelRubricEvaluator{endpoint: server.URL, apiKey: "test-key", model: "test-model", client: server.Client()}
	proposal, err := evaluator.Evaluate(t.Context(), []byte(`{"value":"I checked it."}`), []byte(`{"criteria":["Shows the method","Checks the result"]}`), 2, "math-v1")
	if err != nil {
		t.Fatalf("model evaluator failed: %v", err)
	}
	if proposal.Source != "model_rubric_proposal" || proposal.Score != 2 || proposal.MaxScore != 2 {
		t.Fatalf("unexpected normalized proposal: %#v", proposal)
	}
	if proposal.Confidence != 0.79 || proposal.MasteryEligible || !proposal.ReviewRequired {
		t.Fatalf("unsafe provider policy: %#v", proposal)
	}
}

func TestNormalizeRubricEndpointAcceptsBaseOrCompletionURL(t *testing.T) {
	tests := map[string]string{
		"":                             "",
		"https://api.example.test":     "https://api.example.test/v1/chat/completions",
		"https://api.example.test/v1/": "https://api.example.test/v1/chat/completions",
		"https://api.example.test/v1/chat/completions": "https://api.example.test/v1/chat/completions",
	}
	for input, want := range tests {
		if got := normalizeRubricEndpoint(input); got != want {
			t.Fatalf("normalizeRubricEndpoint(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestConfiguredRubricEvaluatorAllowsLongTimeout(t *testing.T) {
	t.Setenv("GRADING_MODEL_ENDPOINT", "https://api.example.test")
	t.Setenv("GRADING_MODEL_NAME", "test-model")
	t.Setenv("GRADING_MODEL_TIMEOUT_MS", "600000")
	t.Setenv("GRADING_MODEL_ROLLOUT_PERCENT", "25")
	evaluator, ok := newConfiguredRubricEvaluator().(*modelRubricEvaluator)
	if !ok {
		t.Fatal("expected configured model evaluator")
	}
	if evaluator.endpoint != "https://api.example.test/v1/chat/completions" || evaluator.client.Timeout != 10*time.Minute {
		t.Fatalf("unexpected configured evaluator: endpoint=%q timeout=%s", evaluator.endpoint, evaluator.client.Timeout)
	}
	if evaluator.rolloutPercent != 25 {
		t.Fatalf("rollout percent = %d, want 25", evaluator.rolloutPercent)
	}
}

func TestRubricProviderCanaryDecisionIsStableAndBounded(t *testing.T) {
	key := "attempt-123|math-p6-reasoning-v1"
	if rubricProviderSelected(&modelRubricEvaluator{rolloutPercent: 0}, key) {
		t.Fatal("zero percent rollout must exclude the provider")
	}
	if !rubricProviderSelected(&modelRubricEvaluator{rolloutPercent: 100}, key) {
		t.Fatal("full rollout must include the provider")
	}
	evaluator := &modelRubricEvaluator{rolloutPercent: 25}
	first := rubricProviderSelected(evaluator, key)
	for i := 0; i < 20; i++ {
		if got := rubricProviderSelected(evaluator, key); got != first {
			t.Fatalf("canary decision changed for stable key: first=%v got=%v", first, got)
		}
	}
}

func TestFrozenRubricEvaluationSet(t *testing.T) {
	tests := []struct {
		name          string
		proposal      rubricProposal
		wantScore     float64
		wantStatus    string
		wantErrorText string
	}{
		{
			name: "bounds score and confidence",
			proposal: rubricProposal{Score: 99, Confidence: 0.99, Criteria: []rubricProposalCriterion{
				{ID: "method", Criterion: "Shows the method", Score: 2, MaxScore: 1, Status: "met", Evidence: "The answer shows the method."},
				{ID: "check", Criterion: "Checks the result", Score: 1, MaxScore: 1, Status: "met", Evidence: "The answer checks the result."},
			}},
			wantScore: 2, wantStatus: "met",
		},
		{
			name: "numeric score wins over label",
			proposal: rubricProposal{Confidence: 0.6, Criteria: []rubricProposalCriterion{
				{ID: "explain", Criterion: "Explains the choice", Score: 0.5, MaxScore: 1, Status: "met", Evidence: "The answer gives a short explanation."},
			}},
			wantScore: 0.5, wantStatus: "partial",
		},
		{
			name: "evidence is mandatory",
			proposal: rubricProposal{Confidence: 0.5, Criteria: []rubricProposalCriterion{
				{ID: "method", Criterion: "Shows the method", Score: 1, MaxScore: 1, Status: "met"},
			}},
			wantErrorText: "criterion evidence",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := normalizeModelRubricProposal(test.proposal, 2, "math-p6-frozen-v1")
			if test.wantErrorText != "" {
				if err == nil || !strings.Contains(err.Error(), test.wantErrorText) {
					t.Fatalf("error = %v, want text %q", err, test.wantErrorText)
				}
				return
			}
			if err != nil {
				t.Fatalf("normalize proposal: %v", err)
			}
			if got.Score != test.wantScore || got.Criteria[0].Status != test.wantStatus {
				t.Fatalf("normalized proposal = %#v, want score=%v status=%q", got, test.wantScore, test.wantStatus)
			}
			if got.Confidence > 0.79 || got.MasteryEligible || !got.ReviewRequired || got.RubricVersion != "math-p6-frozen-v1" {
				t.Fatalf("unsafe frozen-set result: %#v", got)
			}
		})
	}
}
