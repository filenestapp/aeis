INSERT INTO sources(slug, name, base_url) VALUES
    ('sgexam', 'SG Exam', 'https://sgexam.com')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

CREATE TABLE IF NOT EXISTS practice_papers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL,
    paper_url text NOT NULL UNIQUE,
    primary_level integer NOT NULL CHECK (primary_level BETWEEN 1 AND 6),
    subject text NOT NULL,
    paper_year integer CHECK (paper_year BETWEEN 2000 AND 2100),
    assessment_type text,
    provider text,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS practice_papers_level_subject_year_idx
    ON practice_papers(primary_level, subject, paper_year DESC NULLS LAST);

INSERT INTO schema_migrations(version) VALUES ('014_sgexam_practice_papers') ON CONFLICT DO NOTHING;
