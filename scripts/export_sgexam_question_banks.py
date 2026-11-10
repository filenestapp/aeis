#!/usr/bin/env python3
"""Export staged SGExam rows into one question-bank directory per PDF.

The importer deliberately keeps extraction and presentation separate. This
script turns its stage CSV into the file-based format used by
data/exam_question_bank while preserving the source paper and raw extraction
provenance. Papers with no usable text-layer questions are still exported with
an explicit review note so a later OCR pass can resume from the same directory.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path
from typing import Any


def load_papers(dsn: str, repo_root: Path) -> dict[str, dict[str, Any]]:
    query = """
        SELECT p.id, p.title, p.primary_level, p.subject,
               COALESCE(p.paper_year, 0), f.local_path
        FROM practice_papers p
        JOIN practice_paper_files f
          ON f.practice_paper_id = p.id
         AND f.download_status = 'complete'
        WHERE f.local_path IS NOT NULL
    """
    result = subprocess.run(
        ["psql", dsn, "-At", "-F", "\t", "-v", "ON_ERROR_STOP=1", "-c", query],
        check=True,
        capture_output=True,
        text=True,
    )
    papers: dict[str, dict[str, Any]] = {}
    for row in csv.reader(result.stdout.splitlines(), delimiter="\t"):
        if len(row) != 6:
            continue
        relative_path = Path(row[5])
        absolute_path = (repo_root / relative_path).resolve()
        papers[str(absolute_path)] = {
            "paper_id": int(row[0]),
            "title": row[1],
            "level": row[2],
            "subject": row[3],
            "year": int(row[4] or 0),
            "local_path": str(relative_path),
        }
    return papers


def read_rows(path: Path) -> dict[int, list[dict[str, Any]]]:
    grouped: dict[int, list[dict[str, Any]]] = defaultdict(list)
    if not path.is_file():
        return grouped
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            try:
                paper_id = int(row["practice_paper_id"])
            except (KeyError, TypeError, ValueError):
                continue
            grouped[paper_id].append(row)
    return grouped


def clean_text(value: str | None) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def parse_json(value: str | None, fallback: Any) -> Any:
    try:
        return json.loads(value or "")
    except (TypeError, ValueError, json.JSONDecodeError):
        return fallback


def canonical_number(value: str) -> str:
    return value.split("-", 1)[0].strip()


def row_quality(row: dict[str, Any]) -> tuple[int, int, int, int]:
    status = row.get("quality_status", "")
    confidence = float(row.get("confidence") or 0)
    return (
        1 if status == "accepted" else 0,
        1 if row.get("answer_text") else 0,
        1 if row.get("parse_status") == "parsed" else 0,
        int(confidence * 1000),
    )


def deduplicate(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    selected: dict[str, dict[str, Any]] = {}
    for row in rows:
        number = canonical_number(row.get("question_number", ""))
        if not number:
            continue
        current = selected.get(number)
        if current is None or row_quality(row) > row_quality(current):
            selected[number] = row

    def sort_key(row: dict[str, Any]) -> tuple[int, int, str]:
        number = canonical_number(row.get("question_number", ""))
        try:
            numeric = int(number)
        except ValueError:
            numeric = 10**9
        return (numeric, 0 if number.isdigit() else 1, number)

    return sorted(selected.values(), key=sort_key)


def confidence_label(row: dict[str, Any]) -> str:
    try:
        confidence = float(row.get("confidence") or 0)
    except ValueError:
        confidence = 0
    if row.get("quality_status") == "rejected" or confidence < 0.75:
        return "low"
    if row.get("quality_status") == "review" or confidence < 0.92:
        return "medium"
    return "high"


def normalize_question(row: dict[str, Any], sequence: int) -> dict[str, Any]:
    raw_type = row.get("question_type", "short_answer")
    question_type = "single_choice" if raw_type == "mcq" else "short_answer"
    options = parse_json(row.get("options_json"), [])
    if not isinstance(options, list):
        options = []
    options = [
        {"key": str(option.get("key", "")), "text": clean_text(str(option.get("text", "")))}
        for option in options
        if isinstance(option, dict)
    ]
    answer_text = clean_text(row.get("answer_text"))
    item: dict[str, Any] = {
        "id": sequence,
        "source_question_number": canonical_number(row.get("question_number", "")),
        "section": "",
        "type": question_type,
        "stem": clean_text(row.get("stem")),
        "source": {
            "question_page": int(row["page_start"]) if row.get("page_start", "").isdigit() else None,
            "page_end": int(row["page_end"]) if row.get("page_end", "").isdigit() else None,
            "source_text": row.get("source_text", ""),
        },
        "assets": [],
        "extraction_method": row.get("extraction_method", "unknown"),
        "extraction_confidence": confidence_label(row),
        "quality_status": row.get("quality_status", "pending"),
    }
    if options:
        item["options"] = options
    if answer_text:
        if question_type == "single_choice":
            answer: dict[str, str] = {"value": answer_text}
            normalized = answer_text.casefold()
            for option in options:
                if option["text"].casefold() == normalized or option["key"].casefold() == normalized:
                    answer["option"] = option["key"]
                    break
            item["answer"] = answer
        else:
            item["answer"] = {"value": answer_text}
    return item


def export_csv(path: Path, questions: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "id",
                "section",
                "type",
                "marks",
                "stem",
                "options",
                "answer",
                "assets",
                "question_page",
                "answer_sheet_page",
                "extraction_confidence",
            ]
        )
        for question in questions:
            answer = question.get("answer", {}).get("value", "")
            writer.writerow(
                [
                    question["id"],
                    question.get("section", ""),
                    question["type"],
                    "",
                    question.get("stem", ""),
                    json.dumps(question.get("options", []), ensure_ascii=False),
                    answer,
                    "; ".join(question.get("assets", [])),
                    question.get("source", {}).get("question_page", ""),
                    "",
                    question.get("extraction_confidence", "low"),
                ]
            )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsn", default="postgresql://localhost/schooldb")
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--input-csv", type=Path, required=True)
    parser.add_argument("--fallback-csv", type=Path)
    parser.add_argument("--output-root", type=Path, default=Path("data/exam_question_bank"))
    parser.add_argument("--skip-paper-id", action="append", type=int, default=[])
    args = parser.parse_args()

    repo_root = args.repo_root.resolve()
    output_root = (repo_root / args.output_root).resolve()
    primary = read_rows(args.input_csv)
    fallback = read_rows(args.fallback_csv) if args.fallback_csv else {}
    papers = load_papers(args.dsn, repo_root)
    raw_dir = repo_root / "data/raw/sgexam"
    written = 0
    with_questions = 0
    for pdf_path in sorted(raw_dir.glob("*.pdf")):
        absolute_pdf = str(pdf_path.resolve())
        metadata = papers.get(absolute_pdf)
        if metadata is None or metadata["paper_id"] in args.skip_paper_id:
            continue
        output_dir = output_root / pdf_path.stem
        json_path = output_dir / "questions.json"
        if json_path.is_file():
            continue
        rows = primary.get(metadata["paper_id"]) or fallback.get(metadata["paper_id"]) or []
        questions = [normalize_question(row, index) for index, row in enumerate(deduplicate(rows), start=1)]
        if questions:
            with_questions += 1
        note = (
            "No usable questions were found in the native PDF text layer; run OCR review for this paper."
            if not questions
            else "Questions were exported from the native PDF text layer. OCR/review may still be needed for low-confidence or visual questions."
        )
        payload = {
            "schema_version": "1.0",
            "exam": {
                "title": metadata["title"],
                "school": "",
                "subject": metadata["subject"],
                "level": f"Primary {metadata['level']}" if metadata["level"] else "",
                "term": "",
                "date": f"{metadata['year']}-01-01" if metadata["year"] else None,
                "source_pages": None,
                "source_pdf": metadata["local_path"],
                "paper_id": metadata["paper_id"],
            },
            "extraction_notes": [note, "Answer-sheet page mapping is not inferred when the source layout does not expose it."],
            "questions": questions,
        }
        output_dir.mkdir(parents=True, exist_ok=True)
        json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        export_csv(output_dir / "questions.csv", questions)
        written += 1
        if written == 1 or written % 250 == 0:
            print(f"exported={written} with_questions={with_questions}", flush=True)
    print(f"completed exported={written} with_questions={with_questions}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
