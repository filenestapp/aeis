CREATE TABLE IF NOT EXISTS school_subjects (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    data_year integer NOT NULL CHECK (data_year BETWEEN 2000 AND 2100),
    subject text NOT NULL,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, data_year, subject)
);

CREATE TABLE IF NOT EXISTS school_current_ccas (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    data_year integer NOT NULL CHECK (data_year BETWEEN 2000 AND 2100),
    school_section text NOT NULL DEFAULT '',
    grouping text NOT NULL DEFAULT '',
    generic_name text NOT NULL DEFAULT '',
    customized_name text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, data_year, school_section, grouping, generic_name, customized_name)
);

CREATE TABLE IF NOT EXISTS school_programmes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    data_year integer NOT NULL CHECK (data_year BETWEEN 2000 AND 2100),
    category text NOT NULL CHECK (category IN ('moe', 'alp', 'llp')),
    domain text NOT NULL DEFAULT '',
    title text NOT NULL,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, data_year, category, title)
);

CREATE INDEX IF NOT EXISTS school_subjects_institution_idx
ON school_subjects(institution_id, data_year);

CREATE INDEX IF NOT EXISTS school_current_ccas_institution_idx
ON school_current_ccas(institution_id, data_year);

CREATE INDEX IF NOT EXISTS school_programmes_institution_idx
ON school_programmes(institution_id, data_year);

INSERT INTO schema_migrations(version) VALUES ('003_moe_school_details') ON CONFLICT DO NOTHING;
