package onemap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	defaultBaseURL        = "https://www.onemap.gov.sg"
	tokenRefreshBuffer    = 5 * time.Minute
	defaultRequestTimeout = 30 * time.Second
)

type Config struct {
	BaseURL     string
	Email       string
	Password    string
	AccessToken string
	HTTPClient  *http.Client
}

type Client struct {
	baseURL     string
	email       string
	password    string
	accessToken string
	httpClient  *http.Client

	mu         sync.Mutex
	tokenValue string
	expiresAt  time.Time
}

type Error struct {
	Status  int
	Message string
	Details any
}

func (e *Error) Error() string { return e.Message }

func NewClient(config Config) *Client {
	baseURL := strings.TrimRight(strings.TrimSpace(config.BaseURL), "/")
	if baseURL == "" {
		baseURL = defaultBaseURL
	}
	httpClient := config.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultRequestTimeout}
	}
	return &Client{
		baseURL:     baseURL,
		email:       strings.TrimSpace(config.Email),
		password:    config.Password,
		accessToken: strings.TrimSpace(config.AccessToken),
		httpClient:  httpClient,
	}
}

func (c *Client) token(ctx context.Context) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.accessToken != "" {
		return c.accessToken, nil
	}
	if c.tokenValue != "" && time.Now().Before(c.expiresAt.Add(-tokenRefreshBuffer)) {
		return c.tokenValue, nil
	}
	if c.email == "" || c.password == "" {
		return "", &Error{Status: http.StatusServiceUnavailable, Message: "OneMap credentials are not configured"}
	}

	payload, status, err := c.doJSON(ctx, http.MethodPost, "/api/auth/post/getToken", nil, map[string]string{
		"email":    c.email,
		"password": c.password,
	}, "")
	if err != nil {
		return "", err
	}
	if status < 200 || status >= 300 {
		return "", &Error{Status: status, Message: "OneMap authentication failed"}
	}
	response, ok := payload.(map[string]any)
	if !ok {
		return "", &Error{Status: http.StatusBadGateway, Message: "OneMap authentication returned an invalid response"}
	}
	accessToken, ok := response["access_token"].(string)
	if !ok || strings.TrimSpace(accessToken) == "" {
		return "", &Error{Status: http.StatusBadGateway, Message: "OneMap authentication returned no token"}
	}
	expiresAt := time.Now().Add(72 * time.Hour)
	if rawExpiry, ok := response["expiry_timestamp"].(string); ok {
		if unixSeconds, parseErr := time.ParseDuration(rawExpiry + "s"); parseErr == nil {
			expiresAt = time.Unix(0, 0).Add(unixSeconds)
		}
	} else if rawExpiry, ok := response["expiry_timestamp"].(float64); ok && rawExpiry > 0 {
		expiresAt = time.Unix(int64(rawExpiry), 0)
	}
	c.tokenValue = accessToken
	c.expiresAt = expiresAt
	return accessToken, nil
}

func (c *Client) invalidateToken() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.tokenValue = ""
	c.expiresAt = time.Time{}
}

func (c *Client) JSON(ctx context.Context, path string, query url.Values) (any, error) {
	for attempt := 0; attempt < 2; attempt++ {
		token, err := c.token(ctx)
		if err != nil {
			return nil, err
		}
		payload, status, requestErr := c.doJSON(ctx, http.MethodGet, path, query, nil, token)
		if requestErr != nil {
			return nil, requestErr
		}
		if (status == http.StatusUnauthorized || hasTokenError(payload)) && attempt == 0 {
			c.invalidateToken()
			continue
		}
		if status < 200 || status >= 300 || hasTokenError(payload) {
			return nil, oneMapResponseError(status, payload)
		}
		return payload, nil
	}
	return nil, &Error{Status: http.StatusUnauthorized, Message: "OneMap authentication failed"}
}

func (c *Client) Image(ctx context.Context, path string, query url.Values) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+path+queryString(query), nil)
	if err != nil {
		return nil, &Error{Status: http.StatusBadGateway, Message: "could not create OneMap image request"}
	}
	request.Header.Set("Accept", "image/png")
	response, err := c.httpClient.Do(request)
	if err != nil {
		return nil, &Error{Status: http.StatusServiceUnavailable, Message: "OneMap static map is unavailable"}
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		defer response.Body.Close()
		_, _ = io.Copy(io.Discard, response.Body)
		return nil, &Error{Status: response.StatusCode, Message: "OneMap static map request failed"}
	}
	return response, nil
}

func (c *Client) doJSON(ctx context.Context, method, path string, query url.Values, body any, token string) (any, int, error) {
	var requestBody io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return nil, 0, &Error{Status: http.StatusBadGateway, Message: "could not encode OneMap request"}
		}
		requestBody = strings.NewReader(string(encoded))
	}
	request, err := http.NewRequestWithContext(ctx, method, c.baseURL+path+queryString(query), requestBody)
	if err != nil {
		return nil, 0, &Error{Status: http.StatusBadGateway, Message: "could not create OneMap request"}
	}
	request.Header.Set("Accept", "application/json")
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		request.Header.Set("Authorization", token)
	}
	response, err := c.httpClient.Do(request)
	if err != nil {
		return nil, 0, &Error{Status: http.StatusServiceUnavailable, Message: "OneMap service is unavailable"}
	}
	defer response.Body.Close()
	payload, decodeErr := decodeJSON(response.Body)
	if decodeErr != nil {
		return nil, response.StatusCode, &Error{Status: http.StatusBadGateway, Message: "OneMap returned an invalid response"}
	}
	return payload, response.StatusCode, nil
}

func decodeJSON(reader io.Reader) (any, error) {
	var payload any
	if err := json.NewDecoder(reader).Decode(&payload); err != nil {
		return nil, err
	}
	return payload, nil
}

func queryString(query url.Values) string {
	if len(query) == 0 {
		return ""
	}
	return "?" + query.Encode()
}

func hasTokenError(payload any) bool {
	object, ok := payload.(map[string]any)
	if !ok {
		return false
	}
	errorValue, ok := object["error"].(string)
	if !ok {
		return false
	}
	message := strings.ToLower(errorValue)
	return strings.Contains(message, "token") || strings.Contains(message, "authenticat") || strings.Contains(message, "session") || strings.Contains(message, "unauthor")
}

func oneMapResponseError(status int, payload any) error {
	message := "OneMap request failed"
	if object, ok := payload.(map[string]any); ok {
		if raw, ok := object["error"].(string); ok && strings.TrimSpace(raw) != "" {
			message = raw
		} else if raw, ok := object["status_message"].(string); ok && strings.TrimSpace(raw) != "" {
			message = raw
		}
	}
	if status < 400 {
		status = http.StatusBadGateway
	}
	return &Error{Status: status, Message: message, Details: payload}
}

func IsError(err error) (*Error, bool) {
	var target *Error
	return target, errors.As(err, &target)
}

func ErrorStatus(err error) int {
	if target, ok := IsError(err); ok && target.Status > 0 {
		return target.Status
	}
	return http.StatusBadGateway
}

func ErrorMessage(err error) string {
	if target, ok := IsError(err); ok && target.Message != "" {
		return target.Message
	}
	return fmt.Sprintf("OneMap request failed: %v", err)
}
