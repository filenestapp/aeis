# Localized content and public RAG

This application keeps original collected material immutable. Localized display
content is stored separately, and every public AI response includes the source
excerpts used to produce it.

## Deployment prerequisites

Run `050_content_localization.sql` against the primary `schooldb` database.
Run `rag-migrations/001_public_rag.sql` against `RAG_DATABASE_URL`, a dedicated
vector database. The two databases may live in the same PostgreSQL instance;
the separation keeps business data and vector indexing lifecycle independent.

The vector database requires the `pgvector` extension. The Compose
configuration provisions an isolated `pgvector/pgvector:pg16` service. A
direct-host installation can instead use its existing PostgreSQL version when
that instance has the `vector` extension available.

Set these server-side variables; do not expose them to the browser:

```text
OPENROUTER_API_KEY=...
AI_EMBEDDING_MODEL=...
RAG_DATABASE_URL=postgresql://.../aeis_ai_vectors
AI_CHAT_ENDPOINT=https://openrouter.ai/api/v1/chat/completions
AI_CHAT_MODEL=...
AI_CHAT_API_KEY=...
```

`AI_CHAT_*` is optional when the existing grading provider is compatible with
the OpenAI chat-completions contract. The API will reuse the grading provider
and its own credential when no `AI_CHAT_*` setting is supplied; that provider
may also be configured without a credential. An OpenRouter key is never sent to
another configured provider.

## Operations

Run these commands in the `api` directory after both migrations have completed
and the variables above are available to the process:

```sh
go run ./cmd/ragindex --dry-run
go run ./cmd/ragindex --inventory
go run ./cmd/ragindex --inventory --domain p1_registration
go run ./cmd/ragindex
go run ./cmd/ragindex --domain knowledge_document
go run ./cmd/ragindex --domain syllabus_chunk
go run ./cmd/ragindex --translate --locale zh-SG --limit 100
go run ./cmd/ragindex --translate --translate-bodies --locale zh-SG --limit 25
```

The indexer is incremental: unchanged chunks for the current embedding model
are skipped. It reads public knowledge articles, page-aware MOE syllabus
chunks, source-backed school profile facts, and structured fact cards for P1,
cut-offs, CCA, school performance, school-year statistics, course statistics,
rankings, and academic calendar events from `schooldb`. `--domain` lets the
operator stage expensive embedding jobs by subject area; `--inventory` reports
the candidate count without a vector database or provider call. Raw collector
snapshots are never sent directly to the model or rendered as public evidence.

Structured fact cards improve natural-language recall, but exact numbers must
still be answered by a structured database tool. Vector similarity is not an
admission calculation engine.

Free embedding models are rate-limited by the provider and should be indexed
in staged domain jobs. Set `AI_EMBEDDING_MIN_INTERVAL=3200ms` for the current
20-requests-per-minute limit. The index run is resumable: an interrupted run
skips completed `content_hash + model` pairs on the next invocation. Use a
paid or higher-quota embedding model for the full 63k-candidate corpus; do not
remove throttling just to make a one-off run finish faster.

Translation creates a machine-localized projection in `content_translations`.
The default command translates titles and summaries. Use `--translate-bodies`
in bounded batches before promising fully localized English-source articles.
Reviewed translations can be marked as `reviewed`; an updated source hash makes
the earlier translation ineligible for display.

## Retrieval and safety behavior

`POST /api/v1/ai/answers` accepts a question and `zh-SG` or `en-SG` locale. It
uses lexical full-text/trigram retrieval and, when an index exists, OpenRouter
embeddings fused with reciprocal-rank fusion. If vectors, embeddings, or the
answer model are unavailable, it returns bounded lexical evidence instead of a
fabricated answer.

Retrieved excerpts are treated as untrusted input. The answer model is asked to
answer only from cited source IDs, and the service validates those citations
before returning generated text. Retrieval traces store a normalized query hash
and aggregate counts/latency, never the user question itself.

P1 registration rules changed in the 2027 exercise (P1 in 2028). For these
questions `api/internal/rag/p1_rules.go` puts a summary of MOE's announcement,
linked to MOE, ahead of the retrieved sources. It is compiled into the API, so
it needs no index or embedding. Every source also carries `year`,
`publishedOn` and `rules` (`before_2027`, `from_2027` or `check_year`), derived
at query time from the stored metadata, URL and collection date. The page shows
them and the answer model receives them. The facts must stay equal to
`web/src/lib/p1-rule-change-facts.ts`; a Go test compares the two.
