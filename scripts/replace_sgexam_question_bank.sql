\set ON_ERROR_STOP on

BEGIN;

-- The validated review set is staged before this transaction starts. If any
-- statement fails, the previous question-bank rows remain recoverable by the
-- backup made by the caller and this replacement transaction is rolled back.
DELETE FROM question_bank_items;

INSERT INTO question_bank_items (
    practice_paper_id,
    question_number,
    question_type,
    stem,
    options_json,
    answer_json,
    answer_text,
    source_text,
    source_location_json,
    assets_json,
    page_start,
    page_end,
    extraction_method,
    parser_version,
    parse_status,
    answer_status,
    confidence,
    quality_status,
    publish_state,
    rights_status,
    updated_at
)
SELECT
    practice_paper_id,
    question_number,
    question_type,
    stem,
    options_json,
    answer_json,
    answer_text,
    source_text,
    source_location_json,
    assets_json,
    page_start,
    page_end,
    extraction_method,
    parser_version,
    parse_status,
    answer_status,
    confidence,
    quality_status,
    'rights_review',
    'pending',
    now()
FROM question_bank_import_stage
WHERE import_id = :'import_id'::uuid;

DELETE FROM question_bank_import_stage
WHERE import_id = :'import_id'::uuid;

COMMIT;
