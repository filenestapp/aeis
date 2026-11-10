ALTER TABLE syllabus_documents
    ADD COLUMN IF NOT EXISTS is_current boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS syllabus_document_grades (
    syllabus_document_id uuid NOT NULL REFERENCES syllabus_documents(id) ON DELETE CASCADE,
    grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 6),
    programme text NOT NULL DEFAULT 'standard'
        CHECK (programme IN ('common', 'standard', 'foundation', 'higher')),
    evidence_method text NOT NULL
        CHECK (evidence_method IN ('explicit_title', 'explicit_content', 'curriculum_rule', 'manual')),
    confidence numeric NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    rationale text NOT NULL DEFAULT '',
    analysed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (syllabus_document_id, grade, programme)
);

CREATE INDEX IF NOT EXISTS syllabus_document_grades_grade_document_idx
    ON syllabus_document_grades(grade, syllabus_document_id);

CREATE TABLE IF NOT EXISTS syllabus_chunk_grades (
    syllabus_chunk_id uuid NOT NULL REFERENCES syllabus_chunks(id) ON DELETE CASCADE,
    grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 6),
    evidence_method text NOT NULL
        CHECK (evidence_method IN ('explicit_content', 'document_scope', 'manual')),
    confidence numeric NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    rationale text NOT NULL DEFAULT '',
    analysed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (syllabus_chunk_id, grade)
);

CREATE INDEX IF NOT EXISTS syllabus_chunk_grades_grade_chunk_idx
    ON syllabus_chunk_grades(grade, syllabus_chunk_id);

CREATE INDEX IF NOT EXISTS syllabus_documents_current_subject_idx
    ON syllabus_documents(is_current, subject, version_year DESC NULLS LAST);

INSERT INTO schema_migrations(version) VALUES ('049_syllabus_grade_analysis') ON CONFLICT DO NOTHING;
