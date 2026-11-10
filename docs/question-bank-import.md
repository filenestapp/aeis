# SGExam question bank import

> Current import entrypoint: `scripts/stage_validated_question_bank.py`.
> The extraction-based CSV commands below describe the historical v5 path.
> Current merge SQL rejects legacy and stale content-gate versions.
> See `docs/sgexam-content-quality-20260912.md` for the versioned review workflow.

Apply migration `053_sgexam_review_provenance.sql` before loading current CSVs.
The staging column order now appends `review_provenance, content_gate_version`
after `quality_status`. Use `--asset-destination data/derived/question-bank/assets`
when generating a CSV intended for database import. Omitting it is a preflight
only and does not materialize the source images referenced by the CSV.
Current automatic imports enter review. Human and assistant source-verified
corrections keep their provenance and are protected from automatic overwrites.

> Product boundary (2026-08-19): this corpus is an internal content source for Learning Center assembly, diagnostics, wrong-answer retests, and academic operations. It is not a student or parent browsing product. The existing `/question-bank` route and family-facing API are transitional and must be removed or restricted to operations access.

The importer follows the FileNest extraction order:

1. Read the PDF text layer with `pypdfium2`.
2. Remove the repeated SGExam watermark and measure effective page text.
3. Keep native text only when its character mapping passes the quality gate; a non-empty but corrupted font map is treated as unusable.
4. Send weak or corrupted pages to the FileNest-managed PaddleOCR environment using the same PP-OCRv6 medium CPU configuration.
5. Preserve OCR blocks with page coordinates and rebuild visual reading order before question segmentation.
6. Parse the answer sheet independently and align compact answer cells by their coordinates.
7. Keep source locations and visual-question crops for review; never publish a weak OCR stem as a normal question.
8. Parse question blocks into a staging CSV, then merge them into PostgreSQL.

The collected PDFs are not all text PDFs. A full scan found 115,416 pages, but only 6,370 pages had at least 24 characters after watermark removal. The remaining pages require OCR or review.

The internal selection service may consider only OCR-derived items that pass the content quality gate. Native-text candidates remain unavailable for assignment until a separate review confirms that question boundaries and answer pages were not mixed into the text layer. A PDF can contain a non-empty but corrupted font map, so OCR is required for these ambiguous papers.

The importer follows the shared PDF extraction pattern: `Block (text + bbox) -> Question Group -> independent Answer Key -> validation`. A visual question keeps a source crop under `data/derived/question-bank/assets/<paper-id>/` and is marked `review` or `rejected` until its content is checked.

## Runtime

Run the importer with:

```sh
/Users/USER/Library/Application\ Support/FileNest/PaddleOCR/venv/bin/python \
  scripts/import_sgexam_question_bank.py \
  --dsn 'postgresql://localhost/schooldb' \
  --limit 100 \
	  --offset 0 \
	  --ocr auto \
	  --asset-dir "$PWD/data/derived/question-bank/assets" \
	  > tmp/sgexam-ocr-batch-000.csv \
  2> tmp/sgexam-ocr-batch-000.log
```

Load and merge one completed batch:

```sh
import_id=$(/Users/USER/Library/Application\ Support/FileNest/PaddleOCR/venv/bin/python - <<'PY'
import csv
with open("tmp/sgexam-ocr-batch-000.csv", newline="") as stream:
    print(next(csv.DictReader(stream))["import_id"])
PY
)

psql 'postgresql://localhost/schooldb' -v ON_ERROR_STOP=1 -c "\\copy question_bank_import_stage (import_id, practice_paper_id, question_number, question_type, stem, options_json, answer_json, answer_text, source_text, source_location_json, assets_json, page_start, page_end, extraction_method, parser_version, parse_status, answer_status, confidence, quality_status) FROM 'tmp/sgexam-ocr-batch-000.csv' WITH (FORMAT csv, HEADER true)"
psql 'postgresql://localhost/schooldb' -v ON_ERROR_STOP=1 -v import_id="$import_id" -f scripts/merge_sgexam_question_bank.sql
```

The `--offset` value is over complete downloaded paper files ordered by `practice_papers.id`, so batches can be resumed without reprocessing earlier files. `--ocr never` is useful for a fast native-text pass; `--ocr auto` is the production mode.

## Access boundary

- Imported items default to `publish_state = 'rights_review'` and `rights_status = 'pending'`.
- Family and student accounts must not browse imported records, even when `quality_status = 'accepted'`.
- The existing `/question-bank` route and `/api/v1/question-bank` family access are deprecation targets. Internal review belongs under `/ops/content` or an equivalent operations-only service.
- Learning Center can receive a question version only after content, answer, rights, syllabus, knowledge-node, difficulty, and reviewer gates pass.
- `quality_status = 'accepted'` means extraction/content review passed; it does not mean the item is automatically publishable or suitable for a specific student.
