package auth

import (
	"errors"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/mailer"
)

type Config struct {
	DevMode            bool
	JWTSecret          string
	JWTIssuer          string
	JWTAudience        string
	HashPepper         string
	ChallengeTTL       time.Duration
	SessionTTL         time.Duration
	RateLimit          int
	RateWindow         time.Duration
	SiteURL            string
	EmailSender        mailer.Sender
	GoogleClientID     string
	GoogleClientSecret string
	GoogleRedirectURI  string
}

func (c Config) normalized() (Config, error) {
	if len(c.JWTSecret) < 32 {
		return Config{}, errors.New("AUTH_JWT_SECRET must contain at least 32 characters")
	}
	if c.JWTIssuer == "" {
		c.JWTIssuer = "sg-school-api"
	}
	if c.JWTAudience == "" {
		c.JWTAudience = "sg-school-web"
	}
	if c.ChallengeTTL <= 0 {
		c.ChallengeTTL = 15 * time.Minute
	}
	if c.SessionTTL <= 0 {
		c.SessionTTL = 30 * 24 * time.Hour
	}
	if c.RateLimit <= 0 {
		c.RateLimit = 5
	}
	if c.RateWindow <= 0 {
		c.RateWindow = 15 * time.Minute
	}
	if strings.TrimSpace(c.SiteURL) == "" {
		c.SiteURL = "http://localhost:3000"
	}
	c.SiteURL = strings.TrimRight(strings.TrimSpace(c.SiteURL), "/")
	c.GoogleClientID = strings.TrimSpace(c.GoogleClientID)
	c.GoogleClientSecret = strings.TrimSpace(c.GoogleClientSecret)
	c.GoogleRedirectURI = strings.TrimSpace(c.GoogleRedirectURI)
	if !c.DevMode {
		if c.EmailSender == nil {
			return Config{}, errors.New("production authentication delivery provider is not configured")
		}
	}
	return c, nil
}
