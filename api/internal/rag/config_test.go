package rag

import "testing"

func TestNormalizeChatEndpoint(t *testing.T) {
	if got := normalizeChatEndpoint("https://provider.example"); got != "https://provider.example/v1/chat/completions" {
		t.Fatalf("normalized endpoint = %q", got)
	}
}

func TestConfigDoesNotSendOpenRouterCredentialToGradingProvider(t *testing.T) {
	t.Setenv("OPENROUTER_API_KEY", "embedding-key")
	t.Setenv("AI_CHAT_ENDPOINT", "")
	t.Setenv("AI_CHAT_MODEL", "")
	t.Setenv("AI_CHAT_API_KEY", "")
	t.Setenv("GRADING_MODEL_ENDPOINT", "https://grading.example/v1/chat/completions")
	t.Setenv("GRADING_MODEL_NAME", "grading-model")
	t.Setenv("GRADING_MODEL_API_KEY", "grading-key")

	config := ConfigFromEnvironment()
	if config.ChatEndpoint != "https://grading.example/v1/chat/completions" || config.ChatAPIKey != "grading-key" {
		t.Fatalf("unexpected grading chat configuration: endpoint=%q key=%q", config.ChatEndpoint, config.ChatAPIKey)
	}
}

func TestConfigUsesOpenRouterCredentialForExplicitAIChatProvider(t *testing.T) {
	t.Setenv("OPENROUTER_API_KEY", "openrouter-key")
	t.Setenv("AI_CHAT_ENDPOINT", "https://openrouter.ai/api/v1/chat/completions")
	t.Setenv("AI_CHAT_MODEL", "chat-model")
	t.Setenv("AI_CHAT_API_KEY", "")

	config := ConfigFromEnvironment()
	if config.ChatAPIKey != "openrouter-key" || config.ChatModel != "chat-model" {
		t.Fatalf("unexpected explicit AI chat configuration: model=%q key=%q", config.ChatModel, config.ChatAPIKey)
	}
}
