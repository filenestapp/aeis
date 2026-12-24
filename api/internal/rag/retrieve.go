package rag

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	semanticCandidateLimit = 30
	lexicalCandidateLimit  = 30
	defaultResultLimit     = 8
	rrfOffset              = 60.0
)

type SearchRequest struct {
	Query  string
	Locale string
	Limit  int
}

type SearchResult struct {
	Evidence      []Evidence `json:"evidence"`
	EmbeddingUsed bool       `json:"embeddingUsed"`
	SemanticCount int        `json:"semanticCandidates"`
	LexicalCount  int        `json:"lexicalCandidates"`
	DurationMS    int        `json:"durationMs"`
}

type Evidence struct {
	ID               string         `json:"id"`
	SourceType       string         `json:"sourceType"`
	SourceID         string         `json:"sourceId"`
	SourceDocumentID *int64         `json:"sourceDocumentId,omitempty"`
	SourceURL        string         `json:"sourceUrl,omitempty"`
	SourceLocale     string         `json:"sourceLocale"`
	Title            string         `json:"title"`
	Heading          string         `json:"heading,omitempty"`
	Excerpt          string         `json:"excerpt"`
	Metadata         map[string]any `json:"metadata"`
	RetrievedAt      *time.Time     `json:"retrievedAt,omitempty"`
	Year             int            `json:"year,omitempty"`
	PublishedOn      string         `json:"publishedOn,omitempty"`
	Rules            string         `json:"rules,omitempty"`
	Score            float64        `json:"-"`
}

type rankedEvidence struct {
	Evidence
	semanticRank int
	lexicalRank  int
}

// SearchPublicCorpus combines vector and lexical retrieval with reciprocal-rank
// fusion. If embeddings are disabled, absent, or a provider call fails, it still
// returns bounded deterministic lexical evidence.
func (s *Service) SearchPublicCorpus(ctx context.Context, pool *pgxpool.Pool, request SearchRequest) (SearchResult, error) {
	startedAt := time.Now()
	query := strings.TrimSpace(request.Query)
	if query == "" || utf8.RuneCountInString(query) > 500 {
		return SearchResult{}, fmt.Errorf("query must contain 1 to 500 characters")
	}
	locale := normalizeLocale(request.Locale)
	limit := request.Limit
	if limit <= 0 {
		limit = defaultResultLimit
	}
	if limit > 12 {
		limit = 12
	}

	searchQuery := expandRAGQuery(query)
	lexical, lexicalErr := lexicalCandidates(ctx, pool, searchQuery, lexicalCandidateLimit)
	if lexicalErr != nil {
		return SearchResult{}, lexicalErr
	}
	semantic := []Evidence{}
	embeddingUsed := false
	if s.EmbeddingEnabled() && hasIndexedEmbeddings(ctx, pool, s.EmbeddingModel()) {
		if vectors, embedErr := s.Embed(ctx, []string{searchQuery}); embedErr == nil && len(vectors) == 1 {
			if candidates, semanticErr := semanticCandidates(ctx, pool, s.EmbeddingModel(), vectors[0], semanticCandidateLimit); semanticErr == nil {
				semantic = candidates
				embeddingUsed = true
			}
		}
	}

	fused := withP1Rules(query, locale, fuseCandidates(semantic, lexical, limit), limit)
	result := SearchResult{
		Evidence:      fused,
		EmbeddingUsed: embeddingUsed,
		SemanticCount: len(semantic),
		LexicalCount:  len(lexical),
		DurationMS:    int(time.Since(startedAt).Milliseconds()),
	}
	writeRetrievalTrace(ctx, pool, query, locale, s.EmbeddingModel(), result)
	return result, nil
}

// expandRAGQuery keeps the original question for audit but adds stable
// bilingual education vocabulary for lexical and embedding retrieval. It is
// deliberately dictionary-based; it never changes the user's meaning.
func expandRAGQuery(query string) string {
	terms := []string{strings.TrimSpace(query)}
	translations := []struct{ needle, expansion string }{
		{"报名", "registration"}, {"阶段", "phase"}, {"学额", "vacancy"}, {"申请", "applicants"},
		{"截分点", "cutoff COP score"}, {"录取", "admission"}, {"中学", "secondary school"},
		{"小学", "primary school"}, {"大学", "university"}, {"理工", "polytechnic"},
		{"课程", "curriculum programme course"}, {"教学大纲", "syllabus curriculum"},
		{"校历", "academic calendar"}, {"奖项", "award ranking"}, {"CCA", "co-curricular activity"},
		{"学校", "school"}, {"身份", "citizenship residency"}, {"外国人", "international student"},
		{"永久居民", "permanent resident PR"}, {"公民", "citizen"},
	}
	for _, translation := range translations {
		if strings.Contains(query, translation.needle) {
			terms = append(terms, translation.expansion)
		}
	}
	return strings.Join(terms, " ")
}

func hasIndexedEmbeddings(ctx context.Context, pool *pgxpool.Pool, model string) bool {
	var present bool
	if err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM rag_chunk_embeddings WHERE model = $1)`, model).Scan(&present); err != nil {
		return false
	}
	return present
}

func semanticCandidates(ctx context.Context, pool *pgxpool.Pool, model string, vector []float32, limit int) ([]Evidence, error) {
	rows, err := pool.Query(ctx, `
		SELECT c.id::text, c.source_type, c.source_id, c.source_document_id, COALESCE(c.source_url, ''),
		       c.source_locale, c.title, c.heading, c.content_text, c.metadata_json,
		       c.source_retrieved_at, 1 - (e.embedding <=> $1::vector) AS score
		FROM rag_chunk_embeddings e
		JOIN rag_chunks c ON c.id = e.rag_chunk_id
		WHERE c.is_active AND e.model = $2 AND e.dimensions = $3
		ORDER BY e.embedding <=> $1::vector
		LIMIT $4`, vectorLiteral(vector), model, len(vector), limit)
	if err != nil {
		return nil, fmt.Errorf("query semantic RAG candidates: %w", err)
	}
	defer rows.Close()
	return scanEvidenceRows(rows)
}

func lexicalCandidates(ctx context.Context, pool *pgxpool.Pool, query string, limit int) ([]Evidence, error) {
	rows, err := pool.Query(ctx, `
		WITH q AS (SELECT websearch_to_tsquery('simple', $1) AS terms)
		SELECT c.id::text, c.source_type, c.source_id, c.source_document_id, COALESCE(c.source_url, ''),
		       c.source_locale, c.title, c.heading, c.content_text, c.metadata_json,
		       c.source_retrieved_at,
		       GREATEST(
				CASE WHEN c.search_vector @@ q.terms THEN ts_rank_cd(c.search_vector, q.terms, 32) ELSE 0 END,
				similarity(c.contextual_text, $1)
			) AS score
		FROM rag_chunks c
		CROSS JOIN q
		WHERE c.is_active
		  AND (c.search_vector @@ q.terms OR c.contextual_text ILIKE '%' || $1 || '%' OR similarity(c.contextual_text, $1) >= 0.05)
		ORDER BY score DESC, c.updated_at DESC
		LIMIT $2`, query, limit)
	if err != nil {
		return nil, fmt.Errorf("query lexical RAG candidates: %w", err)
	}
	defer rows.Close()
	return scanEvidenceRows(rows)
}

func scanEvidenceRows(rows pgx.Rows) ([]Evidence, error) {
	items := []Evidence{}
	for rows.Next() {
		var item Evidence
		var metadata []byte
		if err := rows.Scan(
			&item.ID, &item.SourceType, &item.SourceID, &item.SourceDocumentID, &item.SourceURL,
			&item.SourceLocale, &item.Title, &item.Heading, &item.Excerpt, &metadata,
			&item.RetrievedAt, &item.Score,
		); err != nil {
			return nil, fmt.Errorf("scan RAG candidate: %w", err)
		}
		item.Excerpt = trimExcerpt(item.Excerpt)
		if len(metadata) > 0 {
			if err := json.Unmarshal(metadata, &item.Metadata); err != nil {
				return nil, err
			}
		}
		if item.Metadata == nil {
			item.Metadata = map[string]any{}
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func fuseCandidates(semantic, lexical []Evidence, limit int) []Evidence {
	merged := make(map[string]rankedEvidence, len(semantic)+len(lexical))
	merge := func(items []Evidence, semanticSource bool) {
		for index, item := range items {
			entry, found := merged[item.ID]
			if !found {
				entry.Evidence = item
			}
			if semanticSource {
				entry.semanticRank = index + 1
			} else {
				entry.lexicalRank = index + 1
			}
			merged[item.ID] = entry
		}
	}
	merge(semantic, true)
	merge(lexical, false)
	fused := make([]rankedEvidence, 0, len(merged))
	for _, item := range merged {
		score := 0.0
		if item.semanticRank > 0 {
			score += 1 / (rrfOffset + float64(item.semanticRank))
		}
		if item.lexicalRank > 0 {
			score += 1 / (rrfOffset + float64(item.lexicalRank))
		}
		item.Score = score
		fused = append(fused, item)
	}
	sort.SliceStable(fused, func(left, right int) bool {
		if fused[left].Score == fused[right].Score {
			return fused[left].Title < fused[right].Title
		}
		return fused[left].Score > fused[right].Score
	})
	result := make([]Evidence, 0, limit)
	perSource := map[string]int{}
	for _, item := range fused {
		sourceKey := item.SourceType + "\x00" + item.SourceID
		if perSource[sourceKey] >= 2 {
			continue
		}
		perSource[sourceKey]++
		item.ID = fmt.Sprintf("S%d", len(result)+1)
		result = append(result, item.Evidence)
		if len(result) == limit {
			break
		}
	}
	return result
}

func writeRetrievalTrace(ctx context.Context, pool *pgxpool.Pool, query, locale, model string, result SearchResult) {
	digest := sha256.Sum256([]byte(strings.TrimSpace(strings.ToLower(query))))
	_, _ = pool.Exec(ctx, `
		INSERT INTO rag_retrieval_traces(
			query_hash, locale, embedding_model, semantic_candidates, lexical_candidates,
			returned_candidates, embedding_used, duration_ms
		) VALUES ($1, $2, NULLIF($3, ''), $4, $5, $6, $7, $8)`,
		hex.EncodeToString(digest[:]), locale, model, result.SemanticCount, result.LexicalCount,
		len(result.Evidence), result.EmbeddingUsed, result.DurationMS)
}

func normalizeLocale(locale string) string {
	if strings.EqualFold(strings.TrimSpace(locale), "en-SG") {
		return "en-SG"
	}
	return "zh-SG"
}

func trimExcerpt(text string) string {
	value := strings.TrimSpace(text)
	runes := []rune(value)
	if len(runes) <= 1000 {
		return value
	}
	return strings.TrimSpace(string(runes[:1000])) + "…"
}
