\set ON_ERROR_STOP on

BEGIN;

-- Only merge complete question-number sets for papers already in the bank.
-- This prevents a partial/repaired artifact from deleting an older question.
CREATE TEMP TABLE _sgexam_import_papers ON COMMIT DROP AS
WITH staged AS (
    SELECT DISTINCT practice_paper_id, question_number
    FROM question_bank_import_stage
    WHERE import_id = :'import_id'::uuid
      AND parser_version = 'sgexam-high-accuracy-v6'
      AND content_gate_version = '2026-09-12.1'
)
SELECT DISTINCT staged.practice_paper_id
FROM staged
WHERE NOT EXISTS (
    SELECT 1
    FROM question_bank_items existing
    WHERE existing.practice_paper_id = staged.practice_paper_id
      AND NOT EXISTS (
          SELECT 1
          FROM staged replacement
          WHERE replacement.practice_paper_id = existing.practice_paper_id
            AND replacement.question_number = existing.question_number
      )
);

CREATE INDEX _sgexam_import_papers_idx ON _sgexam_import_papers(practice_paper_id);

CREATE TEMP TABLE _sgexam_before ON COMMIT DROP AS
SELECT item.id, to_jsonb(item) AS snapshot
FROM question_bank_items item
JOIN _sgexam_import_papers eligible USING (practice_paper_id);

SELECT format(
    'SGExam import: eligible_papers=%s, skipped_incomplete_papers=%s',
    (SELECT count(*) FROM _sgexam_import_papers),
    (SELECT count(DISTINCT practice_paper_id)
       FROM question_bank_import_stage
      WHERE import_id = :'import_id'::uuid)
      - (SELECT count(*) FROM _sgexam_import_papers)
);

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
    review_provenance,
    content_gate_version,
    publish_state,
    rights_status,
    updated_at
)
SELECT
    staged.practice_paper_id,
    staged.question_number,
    staged.question_type,
    staged.stem,
    staged.options_json,
    staged.answer_json,
    staged.answer_text,
    staged.source_text,
    staged.source_location_json,
    staged.assets_json,
    staged.page_start,
    staged.page_end,
    staged.extraction_method,
    staged.parser_version,
    staged.parse_status,
    staged.answer_status,
    NULL,
    'review',
    'automatic',
    staged.content_gate_version,
    'rights_review',
    'pending',
    now()
FROM question_bank_import_stage staged
JOIN _sgexam_import_papers eligible
  ON eligible.practice_paper_id = staged.practice_paper_id
WHERE staged.import_id = :'import_id'::uuid
  AND staged.parser_version = 'sgexam-high-accuracy-v6'
  AND staged.content_gate_version = '2026-09-12.1'
ON CONFLICT (practice_paper_id, question_number) DO UPDATE SET
    question_type = EXCLUDED.question_type,
    stem = EXCLUDED.stem,
    options_json = EXCLUDED.options_json,
    answer_json = EXCLUDED.answer_json,
    answer_text = EXCLUDED.answer_text,
    source_text = EXCLUDED.source_text,
    source_location_json = EXCLUDED.source_location_json,
    assets_json = EXCLUDED.assets_json,
    page_start = EXCLUDED.page_start,
    page_end = EXCLUDED.page_end,
    extraction_method = EXCLUDED.extraction_method,
    parser_version = EXCLUDED.parser_version,
    parse_status = EXCLUDED.parse_status,
    answer_status = EXCLUDED.answer_status,
    confidence = EXCLUDED.confidence,
    quality_status = EXCLUDED.quality_status,
    review_provenance = EXCLUDED.review_provenance,
    content_gate_version = EXCLUDED.content_gate_version,
    updated_at = now()
WHERE question_bank_items.review_provenance = 'automatic'
  AND question_bank_items.extraction_method <> 'manual'
  AND question_bank_items.publish_state IN ('draft', 'rights_review');

DELETE FROM question_bank_items item
WHERE EXISTS (
    SELECT 1
    FROM question_bank_import_stage staged
    JOIN _sgexam_import_papers eligible
      ON eligible.practice_paper_id = staged.practice_paper_id
    WHERE staged.import_id = :'import_id'::uuid
      AND staged.practice_paper_id = item.practice_paper_id
)
AND NOT EXISTS (
    SELECT 1
    FROM question_bank_import_stage staged
    JOIN _sgexam_import_papers eligible
      ON eligible.practice_paper_id = staged.practice_paper_id
    WHERE staged.import_id = :'import_id'::uuid
      AND staged.practice_paper_id = item.practice_paper_id
      AND staged.question_number = item.question_number
);

WITH solution_pairs AS (
    SELECT solution.id AS solution_paper_id, source.id AS source_paper_id
    FROM practice_papers solution
    JOIN practice_papers source
      ON regexp_replace(solution.title, '(?i)\s+solution', '') = source.title
    WHERE lower(solution.title) ~ '(answer|solution|marking|suggested)'
),
linked_answers AS (
    SELECT
        source_item.id AS source_item_id,
        pair.solution_paper_id,
        solution_item.answer_json,
        solution_item.answer_text,
        solution_item.answer_status,
        solution_item.source_text AS solution_source_text
    FROM solution_pairs pair
    JOIN question_bank_items source_item
      ON source_item.practice_paper_id = pair.source_paper_id
    JOIN question_bank_items solution_item
      ON solution_item.practice_paper_id = pair.solution_paper_id
     AND solution_item.question_number = source_item.question_number
    WHERE source_item.practice_paper_id IN (SELECT practice_paper_id FROM _sgexam_import_papers)
      AND source_item.review_provenance = 'automatic'
      AND source_item.extraction_method <> 'manual'
      AND source_item.publish_state IN ('draft', 'rights_review')
      AND solution_item.review_provenance IN ('human', 'source_verified_assistant')
      AND solution_item.quality_status = 'accepted'
)
UPDATE question_bank_items item
SET solution_paper_id = linked.solution_paper_id,
    answer_json = CASE
        WHEN linked.answer_status IN ('extracted', 'needs_review') THEN linked.answer_json
        ELSE item.answer_json
    END,
    answer_text = CASE
        WHEN linked.answer_status IN ('extracted', 'needs_review') THEN linked.answer_text
        ELSE item.answer_text
    END,
    explanation = NULLIF(linked.solution_source_text, ''),
    answer_status = CASE
        WHEN linked.answer_status IN ('extracted', 'needs_review') THEN linked.answer_status
        ELSE item.answer_status
    END,
    updated_at = now()
FROM linked_answers linked
WHERE item.id = linked.source_item_id;

INSERT INTO question_bank_revision_log(item_id, reason, source_reference, before_json, after_json)
SELECT item.id, 'Validated content import', :'import_id', old.snapshot, to_jsonb(item)
FROM _sgexam_before old JOIN question_bank_items item ON item.id = old.id
WHERE old.snapshot IS DISTINCT FROM to_jsonb(item);

DELETE FROM question_bank_import_stage staged
USING _sgexam_import_papers eligible
WHERE staged.import_id = :'import_id'::uuid
  AND eligible.practice_paper_id = staged.practice_paper_id;

COMMIT;
