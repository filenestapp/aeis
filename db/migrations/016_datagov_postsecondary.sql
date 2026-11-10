CREATE TABLE IF NOT EXISTS institution_statistics (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    academic_year integer NOT NULL CHECK (academic_year BETWEEN 1980 AND 2100),
    metric text NOT NULL CHECK (metric IN ('intake', 'enrolment', 'graduates')),
    sex text NOT NULL DEFAULT '',
    value integer,
    raw_value text,
    source_dataset text NOT NULL,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, academic_year, metric, sex, source_dataset)
);

CREATE INDEX IF NOT EXISTS institution_statistics_lookup_idx
ON institution_statistics(institution_id, academic_year, metric);

CREATE TABLE IF NOT EXISTS education_course_statistics (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    education_level text NOT NULL CHECK (education_level IN ('polytechnic', 'university')),
    academic_year integer NOT NULL CHECK (academic_year BETWEEN 1980 AND 2100),
    sex text NOT NULL DEFAULT '',
    course text NOT NULL,
    intake integer,
    enrolment integer,
    graduates integer,
    source_dataset text NOT NULL,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(education_level, academic_year, sex, course, source_dataset)
);

CREATE INDEX IF NOT EXISTS education_course_statistics_lookup_idx
ON education_course_statistics(education_level, academic_year, course);

INSERT INTO sources(slug, name, base_url) VALUES
    ('data-gov-sg', 'data.gov.sg / MOE', 'https://data.gov.sg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

INSERT INTO schema_migrations(version) VALUES ('016_datagov_postsecondary') ON CONFLICT DO NOTHING;
