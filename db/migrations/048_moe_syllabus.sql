CREATE TABLE IF NOT EXISTS syllabus_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    landing_page_url text NOT NULL,
    document_url text NOT NULL UNIQUE,
    title text NOT NULL,
    subject text NOT NULL,
    education_level text NOT NULL DEFAULT 'primary',
    version_year integer CHECK (version_year IS NULL OR version_year BETWEEN 2000 AND 2100),
    scope text NOT NULL DEFAULT 'primary',
    body_text text NOT NULL DEFAULT '',
    page_count integer NOT NULL DEFAULT 0 CHECK (page_count >= 0),
    extraction_method text NOT NULL DEFAULT 'pdftotext'
        CHECK (extraction_method IN ('pdftotext', 'ocr', 'manual', 'failed')),
    extraction_error text,
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    collected_at timestamptz NOT NULL DEFAULT now(),
    CHECK (jsonb_typeof(metadata_json) = 'object')
);

CREATE INDEX IF NOT EXISTS syllabus_documents_subject_year_idx
    ON syllabus_documents(subject, version_year DESC NULLS LAST, title);

CREATE TABLE IF NOT EXISTS syllabus_chunks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    syllabus_document_id uuid NOT NULL REFERENCES syllabus_documents(id) ON DELETE CASCADE,
    chunk_index integer NOT NULL CHECK (chunk_index >= 0),
    heading text NOT NULL DEFAULT '',
    page_start integer NOT NULL CHECK (page_start > 0),
    page_end integer NOT NULL CHECK (page_end >= page_start),
    content_text text NOT NULL,
    token_count integer NOT NULL DEFAULT 0 CHECK (token_count >= 0),
    search_vector tsvector GENERATED ALWAYS AS (
        to_tsvector('simple', coalesce(heading, '') || E'\n' || coalesce(content_text, ''))
    ) STORED,
    UNIQUE(syllabus_document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS syllabus_chunks_search_idx
    ON syllabus_chunks USING gin(search_vector);
-- Trigram lookup keeps Chinese phrase/substring retrieval useful even though
-- PostgreSQL's simple text configuration does not segment Han characters.
CREATE INDEX IF NOT EXISTS syllabus_chunks_content_trgm_idx
    ON syllabus_chunks USING gin(content_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS syllabus_chunks_document_page_idx
    ON syllabus_chunks(syllabus_document_id, page_start, chunk_index);

CREATE TABLE IF NOT EXISTS syllabus_question_matches (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    syllabus_chunk_id uuid NOT NULL REFERENCES syllabus_chunks(id) ON DELETE CASCADE,
    question_bank_item_id uuid NOT NULL REFERENCES question_bank_items(id) ON DELETE CASCADE,
    match_score numeric CHECK (match_score IS NULL OR (match_score >= 0 AND match_score <= 1)),
    match_method text NOT NULL DEFAULT 'pending'
        CHECK (match_method IN ('pending', 'lexical', 'embedding', 'expert_review', 'ai')),
    rationale text NOT NULL DEFAULT '',
    model text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(syllabus_chunk_id, question_bank_item_id)
);

CREATE INDEX IF NOT EXISTS syllabus_question_matches_question_idx
    ON syllabus_question_matches(question_bank_item_id, match_score DESC NULLS LAST);

INSERT INTO schema_migrations(version) VALUES ('048_moe_syllabus') ON CONFLICT DO NOTHING;
