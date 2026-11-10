# SGExam content quality release: 2026-09-12.1

## Verified defect

Paper 1257, SHA-256 `5a59c682892f7c1334d5f58770be232b2ee6111917f9b8ff19a354ad496deac5`, Booklet A Q3:
the original page 2 shows `9/12 = 3/□`; the printed answer table on page 33 specifies option 4.
Both previous parsers flattened the formula, missed the four single-digit choices, and marked the question accepted.
The v6 paper failed validation but the importer selected the earlier v5 result.

## Changes

- Explicit four-choice source rows support single-character values using their numbering and vertical alignment.
- Declared choice requirements are independent of successful option extraction. Missing choices cannot escape validation through another question type.
- Mathematical OCR requires visual review and source-page assets; confidence alone cannot certify formulas or diagrams.
- Reviewed transcription of Q3 is maintained in `scripts/sgexam_source_verified_1257_q3.json`, separate from generic parser rules. The database correction preserves the original row in the revision log.
- Import requires v6, strict profile, and content gate version `2026-09-12.1`. Older outputs require reprocessing; v5 fallback is disabled.
- Automatic extraction imports as review, with null uncalibrated confidence. Review provenance distinguishes automatic, human, and source-verified assistant work.
- Question parts are preserved separately from supplied answer parts. Unnumbered task keys retain numeric API ordering; booklet keys match legacy conventions.
- Verified or published database records are protected against automatic overwrite. Merge revisions retain before/after evidence. Answer linking is limited to the current import and verified solution evidence.
- New asset snapshots use content hashes and copies; existing imported hard links are detached to prevent parser reruns from changing database evidence.
- The question card displays the printed question number, with the internal key available as a title.

## Verification and limits

All 23 legacy baselines were rebuilt, rather than merely validating old output. Six additional strict failure-family samples and paper 1257 were rebuilt from cached OCR: 30 distinct papers in total.
The strict examples include safe failures: incomplete options, duplicate labels, or ambiguous answer mapping remain held.
These are structural and source-fact regression checks, not a measurement of corpus-wide semantic accuracy.

The database audit queued 13,752 automatically accepted items across 990 papers for renewed review, with before/after snapshots in `question_bank_revision_log`.
The audit is in `output/sgexam/content-audit-applied-20260912.json`.
The source-verified Q3 correction is the only individual transcription changed by this release.

## Next evaluation cycle

Use at least 30–50 source-reviewed papers, stratified by grade, subject and layout. Verify every question in the selected papers, not only successful OCR pages.
Record reference question IDs, exact choices, formulas/diagrams, source crops, answer keys and independent review outcome.
Track missing/duplicate questions, exact option accuracy, formula completeness, answer alignment and false acceptance separately.
Report sample size and uncertainty for the proposed 99% fully-correct auto-usable-question target. That target has not been established by this release.

Run the full rebuild using the FileNest Python runtime:

```
python scripts/verify_sgexam_content_release.py --builder scripts/build_sgexam_high_accuracy_v6.py
python -m unittest discover -s scripts/tests -p 'test*.py'
```

The builder is loaded by each new paper process. Already-running OCR children retain their loaded code; their old gate version prevents new imports.
Previously completed chunks are not automatically reprocessed. Re-audit and explicitly queue their papers under the new content revision before importing them again.
