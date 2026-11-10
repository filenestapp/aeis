CREATE TABLE IF NOT EXISTS p1_parent_volunteers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    area text NOT NULL DEFAULT '',
    details text NOT NULL DEFAULT '',
    service_hours integer,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, source_document_id)
);

CREATE INDEX IF NOT EXISTS p1_parent_volunteers_area_idx
ON p1_parent_volunteers(area, institution_id);

INSERT INTO schema_migrations(version) VALUES ('042_p1_parent_volunteers')
ON CONFLICT DO NOTHING;
