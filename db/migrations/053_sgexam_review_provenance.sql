BEGIN;
ALTER TABLE question_bank_items
    ADD COLUMN IF NOT EXISTS review_provenance text NOT NULL DEFAULT 'automatic',
    ADD COLUMN IF NOT EXISTS content_gate_version text;
ALTER TABLE question_bank_import_stage
    ADD COLUMN IF NOT EXISTS review_provenance text NOT NULL DEFAULT 'automatic',
    ADD COLUMN IF NOT EXISTS content_gate_version text;
CREATE TABLE IF NOT EXISTS question_bank_revision_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id uuid NOT NULL,
    reason text NOT NULL,
    source_reference text NOT NULL,
    before_json jsonb NOT NULL,
    after_json jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO schema_migrations(version) VALUES ('053_sgexam_review_provenance')
ON CONFLICT DO NOTHING;
COMMIT;
