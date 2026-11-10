\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE confidence_before ON COMMIT DROP AS
 SELECT id,confidence FROM question_bank_items
 WHERE parser_version IN ('sgexam-high-accuracy-v5','sgexam-high-accuracy-v6')
 AND review_provenance='automatic' AND extraction_method<>'manual'
 AND confidence IN (0.75,0.95);
UPDATE question_bank_items q SET confidence=NULL
 FROM confidence_before b WHERE q.id=b.id;
INSERT INTO question_bank_revision_log(item_id,reason,source_reference,before_json,after_json)
 SELECT id,'Removed synthetic import confidence; partial field snapshot',
 'stage_validated_question_bank: fixed scores were not calibrated accuracy',
 jsonb_build_object('confidence',confidence),jsonb_build_object('confidence',NULL)
 FROM confidence_before;
COMMIT;
