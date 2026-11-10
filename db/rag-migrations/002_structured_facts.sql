ALTER TABLE rag_chunks
    DROP CONSTRAINT IF EXISTS rag_chunks_source_type_check;

ALTER TABLE rag_chunks
    ADD CONSTRAINT rag_chunks_source_type_check
    CHECK (source_type IN ('knowledge_document', 'syllabus_chunk', 'school_profile', 'structured_fact'));

CREATE INDEX IF NOT EXISTS rag_chunks_domain_idx
    ON rag_chunks((metadata_json->>'domain'))
    WHERE is_active;

CREATE INDEX IF NOT EXISTS rag_chunks_school_idx
    ON rag_chunks((metadata_json->>'schoolSlug'))
    WHERE is_active;

CREATE INDEX IF NOT EXISTS rag_chunks_year_idx
    ON rag_chunks((metadata_json->>'academicYear'))
    WHERE is_active;

INSERT INTO rag_schema_migrations(version) VALUES ('002_structured_facts') ON CONFLICT DO NOTHING;
