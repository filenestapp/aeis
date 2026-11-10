CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS rag_schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rag_index_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    embedding_model text NOT NULL,
    status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
    source_count integer NOT NULL DEFAULT 0 CHECK (source_count >= 0),
    indexed_count integer NOT NULL DEFAULT 0 CHECK (indexed_count >= 0),
    skipped_count integer NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
    error_message text,
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS rag_chunks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_type text NOT NULL CHECK (source_type IN ('knowledge_document', 'syllabus_chunk', 'school_profile')),
    source_id text NOT NULL,
    source_document_id bigint,
    source_url text,
    source_retrieved_at timestamptz,
    source_locale text NOT NULL DEFAULT 'en-SG' CHECK (source_locale IN ('zh-SG', 'en-SG')),
    title text NOT NULL,
    heading text NOT NULL DEFAULT '',
    content_text text NOT NULL,
    contextual_text text NOT NULL,
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    chunk_index integer NOT NULL DEFAULT 0 CHECK (chunk_index >= 0),
    token_count integer NOT NULL DEFAULT 0 CHECK (token_count >= 0),
    content_hash text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    search_vector tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(heading, '')), 'B') ||
        setweight(to_tsvector('simple', coalesce(contextual_text, '')), 'C')
    ) STORED,
    indexed_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (source_type, source_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS rag_chunks_active_source_idx
    ON rag_chunks(is_active, source_type, source_id);
CREATE INDEX IF NOT EXISTS rag_chunks_search_idx
    ON rag_chunks USING gin(search_vector);
CREATE INDEX IF NOT EXISTS rag_chunks_context_trgm_idx
    ON rag_chunks USING gin(contextual_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS rag_chunks_metadata_idx
    ON rag_chunks USING gin(metadata_json);

CREATE TABLE IF NOT EXISTS rag_chunk_embeddings (
    rag_chunk_id uuid NOT NULL REFERENCES rag_chunks(id) ON DELETE CASCADE,
    model text NOT NULL,
    dimensions integer NOT NULL CHECK (dimensions > 0),
    embedding vector NOT NULL,
    content_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (rag_chunk_id, model),
    CHECK (vector_dims(embedding) = dimensions)
);

CREATE INDEX IF NOT EXISTS rag_chunk_embeddings_model_idx
    ON rag_chunk_embeddings(model, updated_at DESC);

CREATE TABLE IF NOT EXISTS rag_retrieval_traces (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    query_hash text NOT NULL,
    locale text NOT NULL CHECK (locale IN ('zh-SG', 'en-SG')),
    embedding_model text,
    semantic_candidates integer NOT NULL DEFAULT 0 CHECK (semantic_candidates >= 0),
    lexical_candidates integer NOT NULL DEFAULT 0 CHECK (lexical_candidates >= 0),
    returned_candidates integer NOT NULL DEFAULT 0 CHECK (returned_candidates >= 0),
    embedding_used boolean NOT NULL DEFAULT false,
    duration_ms integer NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rag_retrieval_traces_created_idx
    ON rag_retrieval_traces(created_at DESC);

INSERT INTO rag_schema_migrations(version) VALUES ('001_public_rag') ON CONFLICT DO NOTHING;
