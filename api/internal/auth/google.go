package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type googleProfile struct {
	Subject       string `json:"sub"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Name          string `json:"name"`
	Picture       string `json:"picture"`
}

type googleTokenResponse struct {
	AccessToken string `json:"access_token"`
	TokenType   string `json:"token_type"`
	ExpiresIn   int    `json:"expires_in"`
	IDToken     string `json:"id_token"`
}

func (s *Service) googleConfigured() bool {
	return s.config.GoogleClientID != "" && s.config.GoogleClientSecret != "" && s.config.GoogleRedirectURI != ""
}

func (s *Service) exchangeGoogleCode(ctx context.Context, code, redirectURI string) (googleProfile, error) {
	if !s.googleConfigured() {
		return googleProfile{}, errors.New("google authentication is not configured")
	}
	redirectURI = strings.TrimSpace(redirectURI)
	if redirectURI == "" || redirectURI != s.config.GoogleRedirectURI {
		return googleProfile{}, errors.New("google redirect URI is invalid")
	}
	form := url.Values{}
	form.Set("code", strings.TrimSpace(code))
	form.Set("client_id", s.config.GoogleClientID)
	form.Set("client_secret", s.config.GoogleClientSecret)
	form.Set("redirect_uri", redirectURI)
	form.Set("grant_type", "authorization_code")
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://oauth2.googleapis.com/token", strings.NewReader(form.Encode()))
	if err != nil {
		return googleProfile{}, err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	client := &http.Client{Timeout: 15 * time.Second}
	response, err := client.Do(request)
	if err != nil {
		return googleProfile{}, err
	}
	defer response.Body.Close()
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return googleProfile{}, fmt.Errorf("google token exchange returned status %d", response.StatusCode)
	}
	var token googleTokenResponse
	if err := json.NewDecoder(response.Body).Decode(&token); err != nil || token.AccessToken == "" {
		return googleProfile{}, errors.New("google token exchange returned no access token")
	}
	profileRequest, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://openidconnect.googleapis.com/v1/userinfo", nil)
	if err != nil {
		return googleProfile{}, err
	}
	profileRequest.Header.Set("Authorization", "Bearer "+token.AccessToken)
	profileResponse, err := client.Do(profileRequest)
	if err != nil {
		return googleProfile{}, err
	}
	defer profileResponse.Body.Close()
	if profileResponse.StatusCode < http.StatusOK || profileResponse.StatusCode >= http.StatusMultipleChoices {
		return googleProfile{}, fmt.Errorf("google userinfo returned status %d", profileResponse.StatusCode)
	}
	var profile googleProfile
	if err := json.NewDecoder(profileResponse.Body).Decode(&profile); err != nil {
		return googleProfile{}, err
	}
	if profile.Subject == "" || profile.Email == "" || !profile.EmailVerified {
		return googleProfile{}, errors.New("google account email is not verified")
	}
	return profile, nil
}
