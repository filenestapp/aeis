CREATE TABLE IF NOT EXISTS p1_registration_windows (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    phase text NOT NULL,
    opens_at timestamptz NOT NULL,
    closes_at timestamptz NOT NULL,
    results_on date,
    raw_value text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(year, phase, source_document_id)
);

CREATE INDEX IF NOT EXISTS p1_registration_windows_year_idx
ON p1_registration_windows(year, opens_at, phase);

CREATE TABLE IF NOT EXISTS p1_registration_live_snapshots (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    live_phase text NOT NULL DEFAULT '',
    opens_at timestamptz,
    closes_at timestamptz,
    total_days integer,
    source_state text NOT NULL DEFAULT '',
    next_phase text NOT NULL DEFAULT '',
    next_eligible text NOT NULL DEFAULT '',
    raw_value text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    retrieved_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(year, source_document_id)
);

CREATE INDEX IF NOT EXISTS p1_registration_live_latest_idx
ON p1_registration_live_snapshots(year, retrieved_at DESC, id DESC);

INSERT INTO schema_migrations(version) VALUES ('043_p1_registration_windows')
ON CONFLICT DO NOTHING;
