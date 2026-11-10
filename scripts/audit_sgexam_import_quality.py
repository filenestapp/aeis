#!/usr/bin/env python3
"""Audit legacy imports and optionally queue unsupported acceptance for review."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path.home() / '.codex/skills/sgexam-question-bank/scripts'))
from validate_question_bank import validate_payload


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    root = ROOT / 'data/exam_question_bank_review_v6_live'
    held = set()
    for path in root.glob('*/questions.json'):
        payload = json.loads(path.read_text())
        report = validate_payload(path, root / 'assets', None, path.parent.name)
        if not report.get('passed'):
            held.add(int(payload['exam']['paper_id']))
    paper_ids = ','.join(str(pid) for pid in sorted(held)) or 'NULL'
    query = f"""
SELECT coalesce(json_agg(row_to_json(target)), '[]'::json) FROM (
 SELECT q.id, q.practice_paper_id, q.question_number, q.quality_status,
 CASE WHEN q.practice_paper_id IN ({paper_ids}) AND q.parser_version LIKE '%v5'
      THEN 'Legacy fallback despite failed v6 validation'
      ELSE 'Mathematical transcription requires visual review' END AS reason
 FROM question_bank_items q JOIN practice_papers p ON p.id=q.practice_paper_id
 WHERE q.review_provenance='automatic' AND q.extraction_method<>'manual'
   AND q.publish_state IN ('draft','rights_review') AND q.quality_status='accepted'
   AND ((q.practice_paper_id IN ({paper_ids}) AND q.parser_version LIKE '%v5')
        OR p.subject ILIKE '%math%')
) target;
"""
    def sql(text):
        return subprocess.run(['psql', 'postgresql://localhost/schooldb', '-X', '-At',
                               '-v', 'ON_ERROR_STOP=1'], input=text, text=True,
                              capture_output=True, check=True).stdout
    targets = json.loads(sql(query))
    result = {'held_v6_papers': len(held), 'review_targets': len(targets),
              'papers': len({q['practice_paper_id'] for q in targets}), 'targets': targets}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, indent=2))
    print(json.dumps({k: v for k, v in result.items() if k != 'targets'}), flush=True)
    if args.apply and targets:
        ids = ','.join("'" + row['id'] + "'::uuid" for row in targets)
        # Lock and snapshot before modification; keep original content for audit
        # and recovery rather than replacing uncertain text with guessed text.
        print(sql(f"""BEGIN;
CREATE TEMP TABLE audit_before ON COMMIT DROP AS
 SELECT id,to_jsonb(q) snapshot FROM question_bank_items q WHERE id IN ({ids});
UPDATE question_bank_items SET quality_status='review',parse_status='needs_review',
 confidence=NULL,updated_at=now() WHERE id IN ({ids})
 AND review_provenance='automatic' AND extraction_method<>'manual';
INSERT INTO question_bank_revision_log(item_id,reason,source_reference,before_json,after_json)
 SELECT q.id,'Re-review: failed v6 fallback or unverified mathematical transcription',
 'SGExam content audit 2026-09-12',b.snapshot,to_jsonb(q)
 FROM audit_before b JOIN question_bank_items q USING(id)
 WHERE b.snapshot IS DISTINCT FROM to_jsonb(q);
COMMIT;"""))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
