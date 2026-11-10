CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sources (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    base_url text NOT NULL
);

CREATE TABLE IF NOT EXISTS crawl_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id bigint NOT NULL REFERENCES sources(id),
    collector text NOT NULL,
    started_at timestamptz NOT NULL,
    finished_at timestamptz,
    status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
    records_written integer NOT NULL DEFAULT 0,
    error text
);

CREATE TABLE IF NOT EXISTS raw_documents (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id bigint NOT NULL REFERENCES crawl_runs(id),
    url text NOT NULL,
    retrieved_at timestamptz NOT NULL,
    http_status integer NOT NULL,
    content_type text,
    sha256 text NOT NULL,
    storage_path text NOT NULL,
    UNIQUE(run_id, url)
);

CREATE TABLE IF NOT EXISTS institutions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL UNIQUE,
    canonical_name text NOT NULL,
    normalized_name text NOT NULL,
    level text NOT NULL CHECK (level IN ('primary', 'secondary', 'jc', 'polytechnic', 'university', 'mixed', 'unknown')),
    moe_school_code text,
    status text NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(normalized_name, level)
);

CREATE UNIQUE INDEX IF NOT EXISTS institutions_moe_code_idx
ON institutions(moe_school_code) WHERE moe_school_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS institutions_level_name_idx
ON institutions(level, canonical_name);

CREATE TABLE IF NOT EXISTS institution_aliases (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    source_id bigint NOT NULL REFERENCES sources(id),
    alias text NOT NULL,
    source_key text,
    UNIQUE(source_id, alias)
);

CREATE TABLE IF NOT EXISTS institution_profiles (
    institution_id bigint PRIMARY KEY REFERENCES institutions(id) ON DELETE CASCADE,
    address text,
    postal_code text,
    planning_area text,
    zone text,
    ownership_type text,
    gender text,
    session text,
    website text,
    phone text,
    email text,
    sap boolean,
    autonomous boolean,
    gifted boolean,
    integrated_programme boolean,
    latitude numeric(10,7),
    longitude numeric(10,7),
    extra_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS p1_registration (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    phase text NOT NULL,
    vacancy integer,
    applicants integer,
    taken_up integer,
    total_vacancy integer,
    ballot_detail text,
    raw_value text,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, year, phase, source_document_id)
);

CREATE TABLE IF NOT EXISTS admission_cutoffs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    academic_year text NOT NULL,
    stage text NOT NULL CHECK (stage IN ('secondary', 'jc', 'polytechnic', 'university')),
    programme text NOT NULL,
    stream text NOT NULL DEFAULT '',
    affiliation text NOT NULL DEFAULT '',
    score_system text NOT NULL,
    score_low numeric,
    score_high numeric,
    grade_profile text,
    gpa numeric,
    intake integer,
    raw_value text,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, academic_year, stage, programme, stream, affiliation, score_system, source_document_id)
);

CREATE TABLE IF NOT EXISTS cca_outcomes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    year integer NOT NULL,
    category text NOT NULL,
    activity text NOT NULL,
    award text NOT NULL DEFAULT '',
    gender text NOT NULL DEFAULT '',
    region text NOT NULL DEFAULT '',
    division text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, year, category, activity, award, gender, region, division, source_document_id)
);

CREATE TABLE IF NOT EXISTS cca_rankings (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    ranking_year integer NOT NULL,
    level text NOT NULL,
    category text NOT NULL,
    rank integer NOT NULL,
    methodology_note text,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, ranking_year, category, source_document_id)
);

CREATE INDEX IF NOT EXISTS p1_year_idx ON p1_registration(year, phase);
CREATE INDEX IF NOT EXISTS cutoff_year_idx ON admission_cutoffs(stage, academic_year);
CREATE INDEX IF NOT EXISTS cca_outcome_year_idx ON cca_outcomes(year, category);

INSERT INTO sources(slug, name, base_url) VALUES
    ('moe', 'MOE SchoolFinder / data.gov.sg', 'https://www.moe.gov.sg/schoolfinder'),
    ('sgschooling', 'SG Schooling', 'https://sgschooling.com'),
    ('schlah', 'SchLah', 'https://schlah.com'),
    ('sgschoolkaki', 'SGSchoolKaki', 'https://sgschoolkaki.com')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

INSERT INTO schema_migrations(version) VALUES ('001_init') ON CONFLICT DO NOTHING;

