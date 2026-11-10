CREATE TABLE IF NOT EXISTS school_syf_results (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    external_result_id bigint NOT NULL UNIQUE,
    institution_id bigint REFERENCES institutions(id) ON DELETE SET NULL,
    result_year integer NOT NULL CHECK (result_year BETWEEN 2000 AND 2100),
    category text NOT NULL,
    level text NOT NULL,
    award text NOT NULL,
    video_json jsonb,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS school_syf_results_school_year_idx
    ON school_syf_results(institution_id, result_year DESC);

INSERT INTO schema_migrations(version) VALUES ('011_schoolmatters_syf_results') ON CONFLICT DO NOTHING;
