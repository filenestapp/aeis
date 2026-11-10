CREATE TABLE IF NOT EXISTS school_nsg_placements (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    competition_id bigint NOT NULL,
    result_year integer NOT NULL CHECK (result_year BETWEEN 2000 AND 2100),
    sport text NOT NULL,
    level text NOT NULL,
    division text NOT NULL DEFAULT '',
    gender text NOT NULL DEFAULT '',
    position integer NOT NULL CHECK (position > 0),
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(institution_id, competition_id, position, source_document_id)
);

CREATE INDEX IF NOT EXISTS school_nsg_placements_school_year_idx
    ON school_nsg_placements(institution_id, result_year DESC);

CREATE TABLE IF NOT EXISTS syf_performance_videos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    external_video_id bigint NOT NULL,
    institution_id bigint REFERENCES institutions(id) ON DELETE SET NULL,
    performance_year integer NOT NULL CHECK (performance_year BETWEEN 2000 AND 2100),
    category text NOT NULL,
    award text,
    level text,
    title text NOT NULL,
    youtube_id text NOT NULL,
    thumbnail_url text,
    channel_name text,
    published_at timestamptz,
    is_verified boolean NOT NULL DEFAULT false,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(external_video_id, source_document_id)
);

CREATE INDEX IF NOT EXISTS syf_performance_videos_school_year_idx
    ON syf_performance_videos(institution_id, performance_year DESC);

CREATE TABLE IF NOT EXISTS district_demographics (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    district text NOT NULL,
    census_year integer NOT NULL CHECK (census_year BETWEEN 2000 AND 2100),
    children_0_to_4 integer NOT NULL,
    children_5_to_9 integer NOT NULL,
    children_10_to_14 integer NOT NULL,
    adults_30_to_34 integer NOT NULL,
    adults_35_to_39 integer NOT NULL,
    adults_40_to_44 integer NOT NULL,
    adults_45_to_49 integer NOT NULL,
    total_residents integer NOT NULL,
    primary_school_age integer NOT NULL,
    secondary_school_age integer NOT NULL,
    parent_age integer NOT NULL,
    future_school_demand_index numeric NOT NULL,
    demand_trend text NOT NULL CHECK (demand_trend IN ('increasing', 'stable', 'decreasing')),
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(district, census_year, source_document_id)
);

CREATE INDEX IF NOT EXISTS district_demographics_year_idx
    ON district_demographics(census_year, district);

INSERT INTO schema_migrations(version) VALUES ('010_schoolmatters_public_insights') ON CONFLICT DO NOTHING;
