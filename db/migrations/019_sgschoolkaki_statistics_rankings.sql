CREATE TABLE IF NOT EXISTS institution_rankings (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    ranking_year integer CHECK (ranking_year BETWEEN 1980 AND 2100),
    ranking_slug text NOT NULL,
    ranking_category text NOT NULL,
    rank integer,
    metric text NOT NULL,
    metric_value numeric,
    metric_text text NOT NULL DEFAULT '',
    scope text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(institution_id, ranking_year, ranking_slug, ranking_category, metric, source_document_id)
);

CREATE INDEX IF NOT EXISTS institution_rankings_lookup_idx
ON institution_rankings(ranking_slug, ranking_year, ranking_category, rank);

CREATE INDEX IF NOT EXISTS institution_rankings_institution_idx
ON institution_rankings(institution_id, ranking_year, ranking_category);

CREATE TABLE IF NOT EXISTS education_statistics (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    statistic_slug text NOT NULL,
    statistic_year integer CHECK (statistic_year BETWEEN 1980 AND 2100),
    category text NOT NULL,
    metric text NOT NULL,
    value_numeric numeric,
    value_text text NOT NULL DEFAULT '',
    unit text NOT NULL DEFAULT '',
    scope text NOT NULL DEFAULT '',
    source_dataset text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(statistic_slug, statistic_year, category, metric, scope, source_document_id)
);

CREATE INDEX IF NOT EXISTS education_statistics_lookup_idx
ON education_statistics(statistic_slug, statistic_year, category, metric);

INSERT INTO schema_migrations(version) VALUES ('019_sgschoolkaki_statistics_rankings') ON CONFLICT DO NOTHING;
