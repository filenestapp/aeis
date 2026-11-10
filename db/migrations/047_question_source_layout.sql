ALTER TABLE question_bank_items
    ADD COLUMN IF NOT EXISTS source_location_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS assets_json jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE question_bank_import_stage
    ADD COLUMN IF NOT EXISTS source_location_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS assets_json jsonb NOT NULL DEFAULT '[]'::jsonb;

INSERT INTO schema_migrations(version) VALUES ('047_question_source_layout')
ON CONFLICT DO NOTHING;
