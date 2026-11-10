ALTER TABLE question_bank_items
    ADD COLUMN IF NOT EXISTS quality_status text NOT NULL DEFAULT 'pending'
        CHECK (quality_status IN ('accepted', 'review', 'rejected', 'pending'));

ALTER TABLE question_bank_import_stage
    ADD COLUMN IF NOT EXISTS quality_status text NOT NULL DEFAULT 'pending'
        CHECK (quality_status IN ('accepted', 'review', 'rejected', 'pending'));

CREATE INDEX IF NOT EXISTS question_bank_items_quality_idx
    ON question_bank_items(quality_status, practice_paper_id);

INSERT INTO schema_migrations(version) VALUES ('046_sgexam_question_quality')
ON CONFLICT DO NOTHING;
