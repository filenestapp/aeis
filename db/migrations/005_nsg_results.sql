INSERT INTO sources(slug, name, base_url) VALUES
    ('nsg', 'National School Games', 'https://nsg.moe.edu.sg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

CREATE TABLE IF NOT EXISTS nsg_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    post_id bigint NOT NULL UNIQUE,
    council text NOT NULL,
    title text NOT NULL,
    sport text,
    event_date text,
    event_year integer CHECK (event_year BETWEEN 2000 AND 2100),
    listing_document_id bigint NOT NULL REFERENCES raw_documents(id),
    detail_document_id bigint REFERENCES raw_documents(id)
);

CREATE TABLE IF NOT EXISTS nsg_attachments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id bigint NOT NULL REFERENCES nsg_events(id) ON DELETE CASCADE,
    filename text NOT NULL,
    url text NOT NULL,
    document_id bigint REFERENCES raw_documents(id),
    UNIQUE(event_id, url)
);

CREATE TABLE IF NOT EXISTS nsg_school_mentions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    event_id bigint NOT NULL REFERENCES nsg_events(id) ON DELETE CASCADE,
    attachment_id bigint NOT NULL REFERENCES nsg_attachments(id) ON DELETE CASCADE,
    mention_kind text NOT NULL DEFAULT 'appeared' CHECK (mention_kind = 'appeared'),
    UNIQUE(institution_id, attachment_id)
);

CREATE INDEX IF NOT EXISTS nsg_events_year_idx ON nsg_events(event_year, council);
CREATE INDEX IF NOT EXISTS nsg_school_mentions_institution_idx ON nsg_school_mentions(institution_id, event_id);

INSERT INTO schema_migrations(version) VALUES ('005_nsg_results') ON CONFLICT DO NOTHING;
