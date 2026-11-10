CREATE TABLE IF NOT EXISTS school_performance_insights (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    performance_year integer NOT NULL CHECK (performance_year BETWEEN 2000 AND 2100),
    score_min numeric,
    score_max numeric,
    students_in_range integer,
    cohort_size integer,
    percentage numeric,
    top10_avg_al numeric,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(institution_id, performance_year, source_document_id)
);

CREATE INDEX IF NOT EXISTS school_performance_insights_school_year_idx
    ON school_performance_insights(institution_id, performance_year DESC);

INSERT INTO schema_migrations(version) VALUES ('009_schoolmatters_insights') ON CONFLICT DO NOTHING;
