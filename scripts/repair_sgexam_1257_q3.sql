\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE correction_before ON COMMIT DROP AS
 SELECT id, to_jsonb(q) snapshot FROM question_bank_items q
 WHERE id='1badd173-5617-44cc-9f85-159c9729cba1'
 AND practice_paper_id=1257 AND question_number='3-paper_1_booklet_a';
DO $$ BEGIN
 IF (SELECT count(*) FROM correction_before) <> 1 THEN
   RAISE EXCEPTION 'Expected exactly one source-verified question';
 END IF;
END $$;
UPDATE question_bank_items SET
 question_type='mcq',
 stem=E'What is the missing number in the box?\n9/12 = 3/□',
 options_json='[{"key":"1","text":"9"},{"key":"2","text":"6"},{"key":"3","text":"3"},{"key":"4","text":"4"}]',
 answer_json='{"value":"4","option":"4","option_text":"4"}',
 answer_text='4',
 assets_json='[{"type":"question_crop","path":"source-verified/1257/booklet-a-q3.png","page":2,"bbox":[200,870,900,1220]}]',
 extraction_method='manual',
 parser_version='sgexam-source-verified-v1',
 review_provenance='source_verified_assistant',
 content_gate_version='2026-09-12.1',
 parse_status='parsed',answer_status='extracted',quality_status='accepted',
 confidence=NULL,updated_at=now()
 WHERE id IN (SELECT id FROM correction_before);
INSERT INTO question_bank_revision_log(item_id,reason,source_reference,before_json,after_json)
 SELECT q.id,'Verified fraction, numeric choices and answer; added source crop',
 'sha256:5a59c682892f7c1334d5f58770be232b2ee6111917f9b8ff19a354ad496deac5; question page 2; answer page 33',
 b.snapshot,to_jsonb(q) FROM correction_before b JOIN question_bank_items q USING(id);
COMMIT;
