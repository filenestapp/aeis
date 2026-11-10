package mailer

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Message contains only the minimum fields needed for transactional email.
// Callers are responsible for keeping sensitive content out of subject lines.
type Message struct {
	To      string
	Subject string
	Text    string
	HTML    string
}

type Sender interface {
	Send(context.Context, Message) error
}

type ResendConfig struct {
	APIKey     string
	From       string
	APIURL     string
	Timeout    time.Duration
	HTTPClient *http.Client
}

type ResendSender struct {
	apiKey string
	from   string
	apiURL string
	client *http.Client
}

func NewResendSender(config ResendConfig) (*ResendSender, error) {
	if strings.TrimSpace(config.APIKey) == "" {
		return nil, errors.New("RESEND_API_KEY is required")
	}
	if strings.TrimSpace(config.From) == "" {
		return nil, errors.New("RESEND_SEND_EMAIL is required")
	}
	if !strings.Contains(config.From, "@") {
		config.From = "noreply@" + strings.TrimSpace(config.From)
	}
	if config.APIURL == "" {
		config.APIURL = "https://api.resend.com/emails"
	}
	if config.Timeout <= 0 {
		config.Timeout = 30 * time.Second
	}
	if config.HTTPClient == nil {
		config.HTTPClient = &http.Client{Timeout: config.Timeout}
	}
	return &ResendSender{apiKey: config.APIKey, from: config.From, apiURL: config.APIURL, client: config.HTTPClient}, nil
}

func (s *ResendSender) Send(ctx context.Context, message Message) error {
	if strings.TrimSpace(message.To) == "" || strings.TrimSpace(message.Subject) == "" || strings.TrimSpace(message.Text) == "" {
		return errors.New("email recipient, subject and text are required")
	}
	payload := map[string]any{
		"from":    s.from,
		"to":      []string{message.To},
		"subject": message.Subject,
		"text":    message.Text,
	}
	if message.HTML != "" {
		payload["html"] = message.HTML
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, s.apiURL, bytes.NewReader(body))
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+s.apiKey)
	request.Header.Set("Content-Type", "application/json")
	response, err := s.client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return fmt.Errorf("resend returned status %d", response.StatusCode)
	}
	return nil
}
