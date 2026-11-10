package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/httpapi"
	"github.com/example/sg-school-db/api/internal/mailer"
	"github.com/example/sg-school-db/api/internal/onemap"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	dsn := env("DATABASE_URL", "postgresql://schooldb:schooldb@localhost:5432/schooldb?sslmode=disable")
	address := env("HTTP_ADDR", ":8080")

	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		slog.Error("create database pool", "error", err)
		os.Exit(1)
	}
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := pool.Ping(ctx); err != nil {
		slog.Error("connect to database", "error", err)
		os.Exit(1)
	}

	var ragPool *pgxpool.Pool
	if ragDSN := strings.TrimSpace(os.Getenv("RAG_DATABASE_URL")); ragDSN != "" {
		candidate, ragErr := pgxpool.New(context.Background(), ragDSN)
		if ragErr != nil {
			slog.Warn("disable RAG vector retrieval", "error", ragErr)
		} else {
			ragContext, ragCancel := context.WithTimeout(context.Background(), 5*time.Second)
			ragErr = candidate.Ping(ragContext)
			ragCancel()
			if ragErr != nil {
				candidate.Close()
				slog.Warn("disable RAG vector retrieval", "error", ragErr)
			} else {
				ragPool = candidate
				defer ragPool.Close()
			}
		}
	}

	familyService := family.NewService(pool)
	devAuth := envBool("AUTH_DEV_MODE", false)
	siteURL := strings.TrimRight(env("NEXT_PUBLIC_SITE_URL", "http://localhost:3000"), "/")
	var emailSender mailer.Sender
	if strings.TrimSpace(os.Getenv("RESEND_API_KEY")) != "" || strings.TrimSpace(os.Getenv("RESEND_SEND_EMAIL")) != "" {
		sender, senderErr := mailer.NewResendSender(mailer.ResendConfig{
			APIKey:  os.Getenv("RESEND_API_KEY"),
			From:    os.Getenv("RESEND_SEND_EMAIL"),
			APIURL:  env("RESEND_API_URL", "https://api.resend.com/emails"),
			Timeout: envDuration("RESEND_TIMEOUT", 30*time.Second),
		})
		if senderErr != nil {
			if !devAuth {
				slog.Error("configure email delivery", "error", senderErr)
				os.Exit(1)
			}
			slog.Warn("email delivery disabled in development", "error", senderErr)
		} else {
			emailSender = sender
		}
	}
	familyService.ConfigureMailer(emailSender, siteURL, devAuth)
	studentService := student.NewService(pool, familyService)
	authService, err := auth.NewService(pool, auth.Config{
		DevMode:            devAuth,
		JWTSecret:          os.Getenv("AUTH_JWT_SECRET"),
		JWTIssuer:          env("AUTH_JWT_ISSUER", "sg-school-api"),
		JWTAudience:        env("AUTH_JWT_AUDIENCE", "sg-school-web"),
		HashPepper:         os.Getenv("AUTH_HASH_PEPPER"),
		SiteURL:            siteURL,
		EmailSender:        emailSender,
		GoogleClientID:     os.Getenv("GOOGLE_CLIENT_ID"),
		GoogleClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET"),
		GoogleRedirectURI:  env("GOOGLE_REDIRECT_URI", siteURL+"/api/auth/google/callback"),
	}, familyService)
	if err != nil {
		slog.Error("configure authentication", "error", err)
		os.Exit(1)
	}

	server := &http.Server{
		Addr: address,
		Handler: httpapi.NewWithOptions(pool, httpapi.Options{
			Auth:    authService,
			RAGDB:   ragPool,
			Family:  familyService,
			Student: studentService,
			OneMap: onemap.NewClient(onemap.Config{
				BaseURL:     os.Getenv("ONEMAP_BASE_URL"),
				Email:       os.Getenv("ONEMAP_EMAIL"),
				Password:    os.Getenv("ONEMAP_PASSWORD"),
				AccessToken: os.Getenv("ONEMAP_ACCESS_TOKEN"),
			}),
			QuestionBankAssetRoot: env("QUESTION_BANK_ASSET_ROOT", "data/derived/question-bank/assets"),
		}),
		ReadHeaderTimeout: envDuration("HTTP_READ_HEADER_TIMEOUT", 5*time.Second),
		ReadTimeout:       envDuration("HTTP_READ_TIMEOUT", 15*time.Second),
		WriteTimeout:      envDuration("HTTP_WRITE_TIMEOUT", 15*time.Minute),
		IdleTimeout:       envDuration("HTTP_IDLE_TIMEOUT", 60*time.Second),
	}
	workerCtx, workerCancel := context.WithCancel(context.Background())
	defer workerCancel()
	go familyService.RunNotificationWorker(workerCtx, envDuration("NOTIFICATION_WORKER_INTERVAL", 30*time.Second))

	go func() {
		slog.Info("API listening", "address", address)
		if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			slog.Error("serve API", "error", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	workerCancel()

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		slog.Error("shutdown API", "error", err)
	}
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func envBool(key string, fallback bool) bool {
	switch os.Getenv(key) {
	case "1", "true", "TRUE", "yes", "YES":
		return true
	case "0", "false", "FALSE", "no", "NO":
		return false
	default:
		return fallback
	}
}

func envDuration(key string, fallback time.Duration) time.Duration {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	duration, err := time.ParseDuration(value)
	if err != nil || duration <= 0 {
		return fallback
	}
	return duration
}
