CREATE TABLE IF NOT EXISTS knowledge_documents (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    url text NOT NULL UNIQUE,
    kind text NOT NULL CHECK (kind IN ('admission', 'calendar', 'news')),
    title text NOT NULL,
    summary text,
    body_text text NOT NULL,
    sitemap_last_modified timestamptz,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS knowledge_documents_kind_modified_idx
    ON knowledge_documents(kind, sitemap_last_modified DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS academic_calendar_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_key text NOT NULL UNIQUE,
    title text NOT NULL,
    description text,
    event_start date NOT NULL,
    event_end date,
    category text,
    tags text[] NOT NULL DEFAULT '{}',
    education_levels text[] NOT NULL DEFAULT '{}',
    event_url text,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academic_calendar_events_date_idx
    ON academic_calendar_events(event_start, category);

INSERT INTO schema_migrations(version) VALUES ('007_moe_knowledge') ON CONFLICT DO NOTHING;
