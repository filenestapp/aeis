package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/example/sg-school-db/api/internal/rag"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	limit := flag.Int("limit", 0, "maximum number of public RAG chunks or translations to process")
	dryRun := flag.Bool("dry-run", false, "report pending RAG chunks without provider or database writes")
	inventory := flag.Bool("inventory", false, "report candidate counts without requiring a vector database or embedding provider")
	domain := flag.String("domain", "", "index only one domain, such as p1_registration, admission_cutoff, syllabus_chunk, or knowledge_document")
	translate := flag.Bool("translate", false, "create or refresh localized knowledge titles and summaries")
	translateBodies := flag.Bool("translate-bodies", false, "also translate full article bodies; requires -translate")
	targetLocale := flag.String("locale", "zh-SG", "target locale for translation")
	flag.Parse()
	if *translateBodies && !*translate {
		slog.Error("-translate-bodies requires -translate")
		os.Exit(2)
	}

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		slog.Error("DATABASE_URL is required")
		os.Exit(2)
	}
	sourcePool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		slog.Error("create source database pool", "error", err)
		os.Exit(1)
	}
	defer sourcePool.Close()

	indexTimeout := 6 * time.Hour
	if configured := os.Getenv("RAG_INDEX_TIMEOUT"); configured != "" {
		if parsed, parseErr := time.ParseDuration(configured); parseErr == nil && parsed > 0 {
			indexTimeout = parsed
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), indexTimeout)
	defer cancel()
	service := rag.NewService(rag.ConfigFromEnvironment())
	if *inventory {
		report, err := service.InventoryPublicCorpus(ctx, sourcePool, *domain)
		if err != nil {
			slog.Error("inventory public RAG corpus", "error", err)
			os.Exit(1)
		}
		writeReport(report)
		return
	}
	if *translate {
		report, err := service.TranslateKnowledgeDocuments(ctx, sourcePool, rag.TranslationOptions{
			Locale: *targetLocale, Limit: *limit, IncludeBodies: *translateBodies,
		})
		if err != nil {
			slog.Error("translate knowledge content", "error", err)
			os.Exit(1)
		}
		writeReport(report)
		return
	}
	ragDatabaseURL := os.Getenv("RAG_DATABASE_URL")
	if ragDatabaseURL == "" {
		slog.Error("RAG_DATABASE_URL is required for vector indexing")
		os.Exit(2)
	}
	ragPool, err := pgxpool.New(context.Background(), ragDatabaseURL)
	if err != nil {
		slog.Error("create RAG vector database pool", "error", err)
		os.Exit(1)
	}
	defer ragPool.Close()
	report, err := service.ReindexPublicCorpus(ctx, sourcePool, ragPool, rag.IndexOptions{Limit: *limit, DryRun: *dryRun, Domain: *domain})
	if err != nil {
		slog.Error("index public RAG corpus", "error", err)
		os.Exit(1)
	}
	writeReport(report)
}

func writeReport(value any) {
	encoded, err := json.Marshal(value)
	if err != nil {
		fmt.Println(`{"error":"could not encode report"}`)
		return
	}
	fmt.Println(string(encoded))
}
