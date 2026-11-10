CREATE TABLE IF NOT EXISTS question_bank_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_paper_id bigint NOT NULL REFERENCES practice_papers(id) ON DELETE CASCADE,
    solution_paper_id bigint REFERENCES practice_papers(id) ON DELETE SET NULL,
    question_number text NOT NULL,
    question_type text NOT NULL DEFAULT 'unknown'
        CHECK (question_type IN ('mcq', 'short_answer', 'structured', 'unknown')),
    stem text NOT NULL,
    options_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    answer_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    answer_text text,
    explanation text,
    source_text text NOT NULL DEFAULT '',
    page_start integer CHECK (page_start IS NULL OR page_start > 0),
    page_end integer CHECK (page_end IS NULL OR page_end >= page_start),
    extraction_method text NOT NULL DEFAULT 'text'
        CHECK (extraction_method IN ('text', 'ocr', 'manual')),
    parser_version text NOT NULL,
    parse_status text NOT NULL DEFAULT 'needs_review'
        CHECK (parse_status IN ('parsed', 'needs_review', 'ocr_required', 'skipped')),
    answer_status text NOT NULL DEFAULT 'missing'
        CHECK (answer_status IN ('extracted', 'missing', 'needs_review')),
    confidence numeric CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
    publish_state text NOT NULL DEFAULT 'rights_review'
        CHECK (publish_state IN ('draft', 'rights_review', 'published', 'retired')),
    rights_status text NOT NULL DEFAULT 'pending'
        CHECK (rights_status IN ('pending', 'approved', 'blocked')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(practice_paper_id, question_number)
);

CREATE TABLE IF NOT EXISTS question_bank_import_stage (
    import_id uuid NOT NULL,
    practice_paper_id bigint NOT NULL REFERENCES practice_papers(id) ON DELETE CASCADE,
    question_number text NOT NULL,
    question_type text NOT NULL,
    stem text NOT NULL,
    options_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    answer_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    answer_text text,
    source_text text NOT NULL DEFAULT '',
    page_start integer,
    page_end integer,
    extraction_method text NOT NULL,
    parser_version text NOT NULL,
    parse_status text NOT NULL,
    answer_status text NOT NULL,
    confidence numeric,
    PRIMARY KEY(import_id, practice_paper_id, question_number)
);

CREATE INDEX IF NOT EXISTS question_bank_import_stage_import_idx
    ON question_bank_import_stage(import_id, practice_paper_id);

CREATE INDEX IF NOT EXISTS question_bank_items_filter_idx
    ON question_bank_items(publish_state, rights_status, parse_status, practice_paper_id);
CREATE INDEX IF NOT EXISTS question_bank_items_answer_idx
    ON question_bank_items(answer_status, question_type);

INSERT INTO schema_migrations(version) VALUES ('045_sgexam_question_bank')
ON CONFLICT DO NOTHING;
