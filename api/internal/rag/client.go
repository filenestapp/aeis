package rag

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	defaultEmbeddingEndpoint = "https://openrouter.ai/api/v1/embeddings"
	defaultChatEndpoint      = "https://openrouter.ai/api/v1/chat/completions"
	maxEmbeddingBatch        = 24
	maxProviderBody          = 16 << 20
)

// Config keeps all AI provider credentials in the Go service boundary. The
// browser never receives these values.
type Config struct {
	EmbeddingEndpoint    string
	EmbeddingModel       string
	EmbeddingAPIKey      string
	ChatEndpoint         string
	ChatModel            string
	ChatAPIKey           string
	EmbeddingMinInterval time.Duration
	HTTPClient           *http.Client
}

// ConfigFromEnvironment reads the existing OpenRouter embedding configuration.
// Chat settings are separate, but retain a backwards-compatible fallback to the
// already configured grading provider until an AI-specific model is selected.
func ConfigFromEnvironment() Config {
	aiChatEndpoint := strings.TrimSpace(os.Getenv("AI_CHAT_ENDPOINT"))
	aiChatModel := strings.TrimSpace(os.Getenv("AI_CHAT_MODEL"))
	aiChatAPIKey := strings.TrimSpace(os.Getenv("AI_CHAT_API_KEY"))
	chatEndpoint, chatModel, chatAPIKey := "", "", ""
	if aiChatEndpoint != "" || aiChatModel != "" || aiChatAPIKey != "" {
		chatEndpoint = aiChatEndpoint
		chatModel = aiChatModel
		chatAPIKey = aiChatAPIKey
		if chatAPIKey == "" {
			chatAPIKey = strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY"))
		}
	} else {
		chatEndpoint = strings.TrimSpace(os.Getenv("GRADING_MODEL_ENDPOINT"))
		chatModel = strings.TrimSpace(os.Getenv("GRADING_MODEL_NAME"))
		chatAPIKey = strings.TrimSpace(os.Getenv("GRADING_MODEL_API_KEY"))
	}
	return Config{
		EmbeddingEndpoint:    strings.TrimSpace(os.Getenv("AI_EMBEDDING_ENDPOINT")),
		EmbeddingModel:       strings.TrimSpace(os.Getenv("AI_EMBEDDING_MODEL")),
		EmbeddingAPIKey:      strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY")),
		ChatEndpoint:         chatEndpoint,
		ChatModel:            chatModel,
		ChatAPIKey:           chatAPIKey,
		EmbeddingMinInterval: envDuration("AI_EMBEDDING_MIN_INTERVAL", 0),
	}
}

func envDuration(key string, fallback time.Duration) time.Duration {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	if duration, err := time.ParseDuration(raw); err == nil && duration >= 0 {
		return duration
	}
	return fallback
}

// Service owns provider calls and deliberately contains no database or HTTP
// handler assumptions, which makes indexing and retrieval independently testable.
type Service struct {
	config Config
	client *http.Client
}

func NewService(config Config) *Service {
	client := config.HTTPClient
	if client == nil {
		// Embedding and chat providers can queue requests for several minutes;
		// the caller context remains the authoritative overall deadline.
		client = &http.Client{Timeout: 10 * time.Minute}
	}
	config.EmbeddingEndpoint = strings.TrimRight(strings.TrimSpace(config.EmbeddingEndpoint), "/")
	config.ChatEndpoint = normalizeChatEndpoint(config.ChatEndpoint)
	if config.EmbeddingEndpoint == "" {
		config.EmbeddingEndpoint = defaultEmbeddingEndpoint
	}
	if config.ChatEndpoint == "" {
		config.ChatEndpoint = defaultChatEndpoint
	}
	return &Service{config: config, client: client}
}

func normalizeChatEndpoint(raw string) string {
	endpoint := strings.TrimRight(strings.TrimSpace(raw), "/")
	if endpoint == "" {
		return ""
	}
	if strings.HasSuffix(endpoint, "/chat/completions") {
		return endpoint
	}
	if strings.HasSuffix(endpoint, "/v1") {
		return endpoint + "/chat/completions"
	}
	return endpoint + "/v1/chat/completions"
}

func (s *Service) EmbeddingEnabled() bool {
	return s != nil && s.config.EmbeddingModel != "" && s.config.EmbeddingAPIKey != ""
}

func (s *Service) ChatEnabled() bool {
	return s != nil && s.config.ChatEndpoint != "" && s.config.ChatModel != ""
}

func (s *Service) EmbeddingModel() string {
	if s == nil {
		return ""
	}
	return s.config.EmbeddingModel
}

type embeddingRequest struct {
	Model string   `json:"model"`
	Input []string `json:"input"`
}

type embeddingResponse struct {
	Data []struct {
		Embedding []float64 `json:"embedding"`
		Index     int       `json:"index"`
	} `json:"data"`
}

// Embed returns normalized vectors in the same order as texts. Empty texts and
// malformed provider responses are rejected instead of silently corrupting the
// active retrieval index.
func (s *Service) Embed(ctx context.Context, texts []string) ([][]float32, error) {
	if !s.EmbeddingEnabled() {
		return nil, errors.New("OpenRouter embedding configuration is unavailable")
	}
	if len(texts) == 0 {
		return [][]float32{}, nil
	}
	if len(texts) > maxEmbeddingBatch {
		return nil, fmt.Errorf("embedding batch exceeds %d items", maxEmbeddingBatch)
	}
	for _, text := range texts {
		if strings.TrimSpace(text) == "" {
			return nil, errors.New("embedding input must not be empty")
		}
	}

	body, err := json.Marshal(embeddingRequest{Model: s.config.EmbeddingModel, Input: texts})
	if err != nil {
		return nil, fmt.Errorf("encode embedding request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.config.EmbeddingEndpoint, bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("create embedding request: %w", err)
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.config.EmbeddingAPIKey)
	req.Header.Set("HTTP-Referer", "https://aeis.local")
	req.Header.Set("X-Title", "Singapore Education Navigator")

	response, err := s.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("call OpenRouter embeddings: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return nil, providerStatusError(response)
	}
	var payload embeddingResponse
	if err := decodeProviderJSON(response.Body, &payload); err != nil {
		return nil, fmt.Errorf("decode embedding response: %w", err)
	}
	if len(payload.Data) != len(texts) {
		return nil, errors.New("embedding response count does not match request")
	}

	vectors := make([][]float32, len(texts))
	for _, item := range payload.Data {
		if item.Index < 0 || item.Index >= len(texts) || len(item.Embedding) == 0 || vectors[item.Index] != nil {
			return nil, errors.New("embedding response has invalid indexes")
		}
		vector := make([]float32, len(item.Embedding))
		var magnitude float64
		for index, value := range item.Embedding {
			if math.IsNaN(value) || math.IsInf(value, 0) {
				return nil, errors.New("embedding response contains a non-finite value")
			}
			vector[index] = float32(value)
			magnitude += value * value
		}
		if magnitude <= 0 {
			return nil, errors.New("embedding response contains a zero vector")
		}
		vectors[item.Index] = vector
	}
	for _, vector := range vectors {
		if vector == nil {
			return nil, errors.New("embedding response is missing an item")
		}
	}
	return vectors, nil
}

func vectorLiteral(vector []float32) string {
	values := make([]string, len(vector))
	for index, value := range vector {
		values[index] = strconv.FormatFloat(float64(value), 'g', -1, 32)
	}
	return "[" + strings.Join(values, ",") + "]"
}

func decodeProviderJSON(reader io.Reader, target any) error {
	limited := io.LimitReader(reader, maxProviderBody+1)
	decoder := json.NewDecoder(limited)
	if err := decoder.Decode(target); err != nil {
		return err
	}
	return nil
}

func providerStatusError(response *http.Response) error {
	limited := io.LimitReader(response.Body, 4097)
	payload, _ := io.ReadAll(limited)
	message := strings.TrimSpace(string(payload))
	if message == "" {
		message = response.Status
	}
	return fmt.Errorf("provider returned HTTP %d: %s", response.StatusCode, message)
}
