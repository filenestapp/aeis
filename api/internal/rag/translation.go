package rag

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

type TranslationOptions struct {
	Locale        string
	Limit         int
	IncludeBodies bool
}

type TranslationReport struct {
	SourceCount     int `json:"sourceCount"`
	TranslatedCount int `json:"translatedCount"`
	SkippedCount    int `json:"skippedCount"`
}

type translationSource struct {
	ID      int64
	Title   string
	Summary string
	Body    string
	Hash    string
}

type translationPayload struct {
	Title   string `json:"title"`
	Summary string `json:"summary"`
	Body    string `json:"body,omitempty"`
}

// TranslateKnowledgeDocuments creates a cacheable localization projection. It
// never mutates source evidence and skips unchanged documents on later runs.
func (s *Service) TranslateKnowledgeDocuments(ctx context.Context, pool *pgxpool.Pool, options TranslationOptions) (TranslationReport, error) {
	if pool == nil {
		return TranslationReport{}, errors.New("database pool is required")
	}
	if !s.ChatEnabled() {
		return TranslationReport{}, errors.New("chat model configuration is unavailable")
	}
	locale := normalizeLocale(options.Locale)
	sources, err := loadTranslationSources(ctx, pool, locale, options.Limit)
	if err != nil {
		return TranslationReport{}, err
	}
	report := TranslationReport{SourceCount: len(sources)}
	for _, source := range sources {
		body := ""
		if options.IncludeBodies {
			body = source.Body
		}
		payload, translateErr := s.translateText(ctx, locale, source.Title, source.Summary, body)
		if translateErr != nil {
			return report, translateErr
		}
		if strings.TrimSpace(payload.Title) == "" {
			return report, errors.New("translation provider returned an empty title")
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO content_translations(
				knowledge_document_id, locale, title, summary, body_text, source_hash,
				status, provider, model, created_at, updated_at
			) VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, 'machine', 'openrouter', $7, now(), now())
			ON CONFLICT (knowledge_document_id, locale) DO UPDATE SET
				title = EXCLUDED.title,
				summary = EXCLUDED.summary,
				body_text = EXCLUDED.body_text,
				source_hash = EXCLUDED.source_hash,
				status = 'machine',
				provider = EXCLUDED.provider,
				model = EXCLUDED.model,
				reviewed_at = NULL,
				updated_at = now()`,
			source.ID, locale, strings.TrimSpace(payload.Title), strings.TrimSpace(payload.Summary),
			strings.TrimSpace(payload.Body), source.Hash, s.config.ChatModel,
		); err != nil {
			return report, fmt.Errorf("save content translation: %w", err)
		}
		report.TranslatedCount++
	}
	return report, nil
}

func loadTranslationSources(ctx context.Context, pool *pgxpool.Pool, locale string, limit int) ([]translationSource, error) {
	if limit <= 0 {
		limit = 100
	}
	if limit > 1000 {
		limit = 1000
	}
	rows, err := pool.Query(ctx, `
		SELECT k.id, k.title, COALESCE(k.summary, ''), k.body_text
		FROM knowledge_documents k
		LEFT JOIN content_translations t
		  ON t.knowledge_document_id = k.id AND t.locale = $1
		WHERE t.knowledge_document_id IS NULL
		   OR t.source_hash <> encode(digest(k.title || E'\n' || COALESCE(k.summary, '') || E'\n' || k.body_text, 'sha256'), 'hex')
		ORDER BY COALESCE(k.sitemap_last_modified, k.collected_at) DESC, k.id DESC
		LIMIT $2`, locale, limit)
	if err != nil {
		return nil, fmt.Errorf("query untranslated content: %w", err)
	}
	defer rows.Close()
	items := []translationSource{}
	for rows.Next() {
		var item translationSource
		if err := rows.Scan(&item.ID, &item.Title, &item.Summary, &item.Body); err != nil {
			return nil, fmt.Errorf("scan untranslated content: %w", err)
		}
		item.Hash = sha256Text(item.Title + "\n" + item.Summary + "\n" + item.Body)
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Service) translateText(ctx context.Context, locale, title, summary, body string) (translationPayload, error) {
	targetLanguage := "Simplified Chinese"
	if locale == "en-SG" {
		targetLanguage = "English"
	}
	input := map[string]string{"title": title, "summary": summary}
	if strings.TrimSpace(body) != "" {
		input["body"] = body
	}
	encodedInput, err := json.Marshal(input)
	if err != nil {
		return translationPayload{}, fmt.Errorf("encode translation input: %w", err)
	}
	requestBody := chatRequest{
		Model:          s.config.ChatModel,
		Temperature:    0,
		ResponseFormat: responseFormat{Type: "json_object"},
		Messages: []chatMessage{
			{Role: "system", Content: strings.Join([]string{
				"Translate the supplied public education content into " + targetLanguage + ".",
				"Preserve official school names, programme acronyms, dates, numbers, and uncertainty.",
				"Do not add facts. Return one JSON object with title, summary, and body when body was supplied.",
			}, " ")},
			{Role: "user", Content: string(encodedInput)},
		},
	}
	encodedRequest, err := json.Marshal(requestBody)
	if err != nil {
		return translationPayload{}, fmt.Errorf("encode translation request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.config.ChatEndpoint, bytes.NewReader(encodedRequest))
	if err != nil {
		return translationPayload{}, fmt.Errorf("create translation request: %w", err)
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	if s.config.ChatAPIKey != "" {
		req.Header.Set("Authorization", "Bearer "+s.config.ChatAPIKey)
	}
	req.Header.Set("HTTP-Referer", "https://aeis.local")
	req.Header.Set("X-Title", "Singapore Education Navigator")
	response, err := s.client.Do(req)
	if err != nil {
		return translationPayload{}, fmt.Errorf("call translation provider: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return translationPayload{}, providerStatusError(response)
	}
	var envelope chatResponse
	if err := decodeProviderJSON(response.Body, &envelope); err != nil {
		return translationPayload{}, fmt.Errorf("decode translation response: %w", err)
	}
	if len(envelope.Choices) == 0 {
		return translationPayload{}, errors.New("translation provider returned no message")
	}
	var payload translationPayload
	if err := json.Unmarshal([]byte(stripJSONFence(envelope.Choices[0].Message.Content)), &payload); err != nil {
		return translationPayload{}, fmt.Errorf("decode translation payload: %w", err)
	}
	return payload, nil
}
