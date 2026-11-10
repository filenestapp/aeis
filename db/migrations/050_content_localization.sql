CREATE TABLE IF NOT EXISTS content_translations (
    knowledge_document_id bigint NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    locale text NOT NULL CHECK (locale IN ('zh-SG', 'en-SG')),
    title text NOT NULL,
    summary text,
    body_text text,
    source_hash text NOT NULL,
    status text NOT NULL DEFAULT 'machine'
        CHECK (status IN ('machine', 'reviewed', 'stale', 'failed')),
    provider text,
    model text,
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (knowledge_document_id, locale),
    CHECK ((status <> 'reviewed') OR reviewed_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS content_translations_locale_status_idx
    ON content_translations(locale, status, updated_at DESC);

INSERT INTO schema_migrations(version) VALUES ('050_content_localization') ON CONFLICT DO NOTHING;
