package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSavedComparisonLifecycle(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatalf("create test database pool: %v", err)
	}
	defer pool.Close()

	var slugs []string
	rows, err := pool.Query(context.Background(), `SELECT slug FROM institutions ORDER BY id LIMIT 2`)
	if err != nil {
		t.Fatalf("query comparison schools: %v", err)
	}
	for rows.Next() {
		var slug string
		if err := rows.Scan(&slug); err != nil {
			t.Fatalf("scan comparison school: %v", err)
		}
		slugs = append(slugs, slug)
	}
	rows.Close()
	if len(slugs) != 2 {
		t.Fatalf("expected two schools for comparison, got %d", len(slugs))
	}

	familyService := family.NewService(pool)
	authService, err := auth.NewService(pool, auth.Config{
		DevMode:     true,
		JWTSecret:   "comparison-integration-test-secret-at-least-32-characters",
		JWTIssuer:   "comparison-integration-test",
		JWTAudience: "comparison-integration-web",
		HashPepper:  "comparison-integration-pepper",
	}, familyService)
	if err != nil {
		t.Fatalf("create authentication service: %v", err)
	}
	studentService := student.NewService(pool, familyService)
	handler := NewWithOptions(pool, Options{Auth: authService, Family: familyService, Student: studentService})
	token := signInIntegrationUser(t, handler, fmt.Sprintf("comparison-owner-%d@example.test", time.Now().UnixNano()))
	body := map[string]any{"title": "Secondary shortlist", "schoolSlugs": slugs}
	created := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/comparisons", body, token, map[string]string{"Idempotency-Key": "comparison-create"})
	if created.Code != http.StatusCreated {
		t.Fatalf("create comparison status = %d, body = %s", created.Code, created.Body.String())
	}
	var createdPayload struct {
		Data struct {
			ID          string   `json:"id"`
			SchoolSlugs []string `json:"schoolSlugs"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, created, &createdPayload)
	if createdPayload.Data.ID == "" || len(createdPayload.Data.SchoolSlugs) != 2 {
		t.Fatalf("unexpected saved comparison: %#v", createdPayload.Data)
	}
	replay := performJSONRequestWithHeaders(t, handler, http.MethodPost, "/api/v1/comparisons", body, token, map[string]string{"Idempotency-Key": "comparison-create"})
	if replay.Code != http.StatusCreated {
		t.Fatalf("comparison replay status = %d, body=%s", replay.Code, replay.Body.String())
	}
	var replayPayload struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, replay, &replayPayload)
	if replayPayload.Data.ID != createdPayload.Data.ID {
		t.Fatalf("comparison replay returned a different resource: created=%s replay=%s", createdPayload.Data.ID, replayPayload.Data.ID)
	}
	list := performJSONRequest(t, handler, http.MethodGet, "/api/v1/comparisons", nil, token)
	if list.Code != http.StatusOK {
		t.Fatalf("list comparisons status = %d, body = %s", list.Code, list.Body.String())
	}
	var listPayload struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	decodeRecorderJSON(t, list, &listPayload)
	if len(listPayload.Data) != 1 || listPayload.Data[0].ID != createdPayload.Data.ID {
		t.Fatalf("unexpected comparison list: %#v", listPayload.Data)
	}
	deleted := performJSONRequest(t, handler, http.MethodDelete, "/api/v1/comparisons/"+createdPayload.Data.ID, nil, token)
	if deleted.Code != http.StatusOK {
		t.Fatalf("delete comparison status = %d, body = %s", deleted.Code, deleted.Body.String())
	}
}
