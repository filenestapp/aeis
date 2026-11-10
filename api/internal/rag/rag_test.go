package rag

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

type roundTripperFunc func(*http.Request) (*http.Response, error)

func (f roundTripperFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return f(request)
}

func TestChunkTextKeepsUnicodeBoundariesAndOverlap(t *testing.T) {
	text := strings.Repeat("新加坡教育规划", 600)
	chunks := chunkText(text)
	if len(chunks) < 2 {
		t.Fatalf("expected multiple chunks, got %d", len(chunks))
	}
	for _, chunk := range chunks {
		if len([]rune(chunk)) > chunkCharacterLimit {
			t.Fatalf("chunk length = %d, want <= %d", len([]rune(chunk)), chunkCharacterLimit)
		}
		if !utf8Valid(chunk) {
			t.Fatal("chunk is not valid UTF-8")
		}
	}
	if !strings.Contains(chunks[1], string([]rune(chunks[0])[len([]rune(chunks[0]))-chunkOverlapRunes:])) {
		t.Fatal("successive chunks do not preserve overlap")
	}
}

func TestSyllabusEmbeddingChunksStayBelowProviderSafeLimit(t *testing.T) {
	chunks := chunkTextForEmbedding(strings.Repeat("curriculum term ", 1000))
	if len(chunks) < 2 {
		t.Fatalf("expected multiple syllabus chunks, got %d", len(chunks))
	}
	for _, chunk := range chunks {
		if len([]rune(chunk)) > syllabusChunkLimit {
			t.Fatalf("syllabus chunk length = %d, want <= %d", len([]rune(chunk)), syllabusChunkLimit)
		}
	}
}

func TestFuseCandidatesUsesBothRetrievalModesAndStableCitationIDs(t *testing.T) {
	semantic := []Evidence{{ID: "chunk-a", Title: "A", SourceType: "knowledge_document", SourceID: "a"}, {ID: "chunk-b", Title: "B", SourceType: "knowledge_document", SourceID: "b"}}
	lexical := []Evidence{{ID: "chunk-b", Title: "B", SourceType: "knowledge_document", SourceID: "b"}, {ID: "chunk-c", Title: "C", SourceType: "knowledge_document", SourceID: "c"}}
	result := fuseCandidates(semantic, lexical, 3)
	if len(result) != 3 {
		t.Fatalf("result count = %d, want 3", len(result))
	}
	if result[0].Title != "B" || result[0].ID != "S1" {
		t.Fatalf("first fused result = %+v, want B with S1", result[0])
	}
	if result[1].ID != "S2" || result[2].ID != "S3" {
		t.Fatalf("citation IDs = %q, %q, want S2, S3", result[1].ID, result[2].ID)
	}
}

func TestExpandRAGQueryAddsBilingualEducationTerms(t *testing.T) {
	expanded := expandRAGQuery("P1 报名阶段有什么差别？")
	if !strings.Contains(expanded, "registration") || !strings.Contains(expanded, "phase") {
		t.Fatalf("expanded query = %q", expanded)
	}
}

func TestEmbedMaintainsProviderIndexOrder(t *testing.T) {
	service := NewService(Config{
		EmbeddingModel:  "test-embedding",
		EmbeddingAPIKey: "key",
		HTTPClient: &http.Client{Transport: roundTripperFunc(func(request *http.Request) (*http.Response, error) {
			if request.Method != http.MethodPost || !strings.HasSuffix(request.URL.Path, "/embeddings") {
				t.Fatalf("unexpected embedding request: %s %s", request.Method, request.URL)
			}
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"application/json"}},
				Body:       io.NopCloser(strings.NewReader(`{"data":[{"index":1,"embedding":[0.2,0.8]},{"index":0,"embedding":[0.1,0.9]}]}`)),
			}, nil
		})},
	})
	vectors, err := service.Embed(context.Background(), []string{"first", "second"})
	if err != nil {
		t.Fatalf("Embed returned error: %v", err)
	}
	if vectors[0][0] != 0.1 || vectors[1][0] != 0.2 {
		t.Fatalf("embedding order = %#v", vectors)
	}
}

func TestValidAnswerRejectsUnknownCitationAndAllowsGroundedAnswer(t *testing.T) {
	evidence := []Evidence{{ID: "S1"}, {ID: "S2"}}
	if !validAnswer(answerPayload{Answer: "The evidence supports this [S1].", Sources: []string{"S1"}}, evidence) {
		t.Fatal("grounded answer was rejected")
	}
	if validAnswer(answerPayload{Answer: "Unsupported claim [S3].", Sources: []string{"S3"}}, evidence) {
		t.Fatal("unknown citation was accepted")
	}
}

func utf8Valid(value string) bool {
	return strings.ToValidUTF8(value, "") == value
}
