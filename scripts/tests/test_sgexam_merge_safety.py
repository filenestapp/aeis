"""Exercise the actual merge SQL against temporary shadow tables.

Needs psql and TEST_DATABASE_URL, a migrated throwaway database.
"""
import os
import subprocess
import unittest
from pathlib import Path

from psycopg.conninfo import conninfo_to_dict

ROOT = Path(__file__).resolve().parents[2]


class MergeSafetyTests(unittest.TestCase):
    def test_legacy_stage_rejected_and_verified_record_preserved(self):
        url = os.environ.get('TEST_DATABASE_URL')
        self.assertTrue(url, 'TEST_DATABASE_URL is not configured')
        self.assertRegex(conninfo_to_dict(url).get('dbname', ''), r'(^|[_-])test([_-]|$)',
                         'refusing to run against a database not named as a test database')
        setup = r"""
\set ON_ERROR_STOP on
\set import_id '11111111-1111-4111-8111-111111111111'
CREATE TEMP TABLE question_bank_items (LIKE public.question_bank_items INCLUDING ALL);
CREATE TEMP TABLE question_bank_import_stage (LIKE public.question_bank_import_stage INCLUDING ALL);
CREATE TEMP TABLE question_bank_revision_log (LIKE public.question_bank_revision_log INCLUDING ALL);
INSERT INTO question_bank_items(practice_paper_id,question_number,stem,parser_version,quality_status,review_provenance,extraction_method)
VALUES (1,'1','verified stem','sgexam-source-verified-v1','accepted','source_verified_assistant','manual'),
       (2,'1','old automatic stem','sgexam-high-accuracy-v5','accepted','automatic','ocr');
INSERT INTO question_bank_import_stage(import_id,practice_paper_id,question_number,question_type,stem,extraction_method,parser_version,parse_status,answer_status,quality_status,content_gate_version)
SELECT :'import_id'::uuid,pid,'1','short_answer','new automatic stem','ocr',
       CASE WHEN pid=3 THEN 'sgexam-high-accuracy-v5' ELSE 'sgexam-high-accuracy-v6' END,
       'needs_review','missing','accepted',CASE WHEN pid=3 THEN NULL ELSE '2026-09-12.1' END
FROM generate_series(1,3) pid;
"""
        assertions = r"""
DO $$ BEGIN
 IF (SELECT stem FROM question_bank_items WHERE practice_paper_id=1) <> 'verified stem' THEN
   RAISE EXCEPTION 'Verified content was overwritten'; END IF;
 IF (SELECT quality_status FROM question_bank_items WHERE practice_paper_id=2) <> 'review' THEN
   RAISE EXCEPTION 'Automatic acceptance was preserved'; END IF;
 IF EXISTS (SELECT 1 FROM question_bank_items WHERE practice_paper_id=3) THEN
   RAISE EXCEPTION 'Legacy stage bypassed version gate'; END IF;
 IF (SELECT count(*) FROM question_bank_revision_log) <> 1 THEN
   RAISE EXCEPTION 'Missing revision evidence'; END IF;
END $$;
"""
        result = subprocess.run(['psql',url,'-X'],
            input=setup + (ROOT/'scripts/merge_sgexam_question_bank.sql').read_text() + assertions,
            text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
