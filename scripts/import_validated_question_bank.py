#!/usr/bin/env python3
"""Convert validated high-accuracy review JSON into the database stage CSV."""

from __future__ import annotations

import argparse
import csv
import glob
import json
import re
import uuid
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


EXPECTED_PARSER_VERSION = "sgexam-high-accuracy-v5"
CSV_FIELDS = [
    "import_id",
    "practice_paper_id",
    "question_number",
    "question_type",
    "stem",
    "options_json",
    "answer_json",
    "answer_text",
    "source_text",
    "source_location_json",
    "assets_json",
    "page_start",
    "page_end",
    "extraction_method",
    "parser_version",
    "parse_status",
    "answer_status",
    "confidence",
    "quality_status",
]


def read_completed_papers(repo_root: Path, state_glob: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for path in sorted(glob.glob(str(repo_root / state_glob))):
        with open(path, encoding="utf-8") as handle:
            records.extend(json.loads(line) for line in handle if line.strip())

    completed = [record for record in records if record.get("status") == "completed"]
    by_paper: dict[int, dict[str, Any]] = {}
    for record in completed:
        paper_id = int(record["paper_id"])
        previous = by_paper.get(paper_id)
        if previous is not None and previous != record:
            raise ValueError(f"duplicate completed state for paper {paper_id}")
        by_paper[paper_id] = record
    return [by_paper[paper_id] for paper_id in sorted(by_paper)]


def safe_component(value: str) -> str:
    value = re.sub(r"[^A-Za-z0-9_]+", "_", value).strip("_")
    return value or "component"


def question_numbers(questions: list[dict[str, Any]]) -> dict[int, str]:
    """Make database keys unique while preserving numeric API ordering."""
    by_base: defaultdict[str, list[tuple[int, dict[str, Any]]]] = defaultdict(list)
    for index, question in enumerate(questions):
        base = str(question.get("source_question_number") or "").strip()
        if not base:
            raise ValueError(f"question {index + 1} has no source question number")
        by_base[base].append((index, question))

    result: dict[int, str] = {}
    for base, entries in by_base.items():
        if len(entries) == 1:
            result[entries[0][0]] = base
            continue
        occurrences: Counter[str] = Counter()
        for index, question in entries:
            component = safe_component(str(question.get("section") or "component"))
            occurrences[component] += 1
            suffix = f"-{occurrences[component]}" if occurrences[component] > 1 else ""
            result[index] = f"{base}-{component}{suffix}"
    return result


def confidence_value(question: dict[str, Any]) -> str:
    if question.get("quality_status") == "accepted":
        return "0.95"
    if question.get("quality_status") == "review":
        return "0.75"
    return "0.50"


def assets_for_question(
    question: dict[str, Any], asset_root: Path, source_page: int | None
) -> list[dict[str, Any]]:
    assets: list[dict[str, Any]] = []
    for raw_path in question.get("assets") or []:
        relative = Path(str(raw_path))
        if relative.is_absolute() or ".." in relative.parts:
            raise ValueError(f"unsafe asset path: {raw_path}")
        if not (asset_root / relative).is_file():
            raise ValueError(f"missing asset: {asset_root / relative}")
        page = source_page
        match = re.search(r"-p-(\d+)", relative.name)
        if match:
            page = int(match.group(1))
        assets.append(
            {
                "type": "question_crop",
                "path": relative.as_posix(),
                "page": page or 0,
                "bbox": [],
            }
        )
    return assets


def build_rows(
    repo_root: Path,
    records: list[dict[str, Any]],
    output_root: Path,
    asset_root: Path,
    import_id: str,
) -> tuple[list[dict[str, str]], dict[str, int]]:
    rows: list[dict[str, str]] = []
    counters: Counter[str] = Counter()
    seen_papers: set[int] = set()
    for record in records:
        paper_id = int(record["paper_id"])
        if paper_id in seen_papers:
            raise ValueError(f"duplicate paper {paper_id}")
        seen_papers.add(paper_id)
        stem = str(record["pdf_stem"])
        json_path = output_root / stem / "questions.json"
        if not json_path.is_file():
            raise ValueError(f"missing output: {json_path}")
        payload = json.loads(json_path.read_text(encoding="utf-8"))
        summary = payload.get("quality_summary") or {}
        if payload.get("parser_version") != EXPECTED_PARSER_VERSION:
            raise ValueError(f"unexpected parser version in {json_path}")
        if summary.get("structural_gate_passed") is not True:
            raise ValueError(f"structural gate is not passed: {json_path}")
        if int((payload.get("exam") or {}).get("paper_id") or -1) != paper_id:
            raise ValueError(f"paper ID mismatch: {json_path}")

        questions = payload.get("questions") or []
        numbers = question_numbers(questions)
        for index, question in enumerate(questions):
            quality = str(question.get("quality_status") or "review")
            if quality not in {"accepted", "review"}:
                raise ValueError(f"unsupported question quality {quality}: {json_path}")
            source = question.get("source") or {}
            page_start = source.get("question_page")
            page_end = source.get("page_end") or page_start
            answer = question.get("answer") or {}
            answer_value = answer.get("value") if isinstance(answer, dict) else None
            answer_json: dict[str, Any] = dict(answer) if isinstance(answer, dict) else {}
            if question.get("parts"):
                answer_json["parts"] = question["parts"]
            options = question.get("options") or []
            raw_type = question.get("type")
            question_type = {
                "single_choice": "mcq",
                "structured": "structured",
                "short_answer": "short_answer",
            }.get(raw_type, "unknown")
            parse_status = "parsed" if quality == "accepted" else "needs_review"
            answer_status = (
                "extracted" if quality == "accepted" else "needs_review"
            ) if answer_value not in (None, "") else "missing"
            source_locations = []
            if page_start:
                source_locations.append({"page": int(page_start), "bbox": []})
            assets = assets_for_question(question, asset_root, page_start)
            rows.append(
                {
                    "import_id": import_id,
                    "practice_paper_id": str(paper_id),
                    "question_number": numbers[index],
                    "question_type": question_type,
                    "stem": str(question.get("stem") or ""),
                    "options_json": json.dumps(options, ensure_ascii=False),
                    "answer_json": json.dumps(answer_json, ensure_ascii=False),
                    "answer_text": "" if answer_value in (None, "") else str(answer_value),
                    "source_text": str(source.get("source_text") or ""),
                    "source_location_json": json.dumps(source_locations, ensure_ascii=False),
                    "assets_json": json.dumps(assets, ensure_ascii=False),
                    "page_start": "" if page_start is None else str(int(page_start)),
                    "page_end": "" if page_end is None else str(int(page_end)),
                    "extraction_method": str(question.get("extraction_method") or "ocr"),
                    "parser_version": EXPECTED_PARSER_VERSION,
                    "parse_status": parse_status,
                    "answer_status": answer_status,
                    "confidence": confidence_value(question),
                    "quality_status": quality,
                }
            )
            counters["questions"] += 1
            counters[f"quality:{quality}"] += 1
            counters[f"type:{question_type}"] += 1
            counters["answered"] += answer_value not in (None, "")
            counters["asset_questions"] += bool(assets)
    if not rows:
        raise ValueError("no validated questions found")
    return rows, dict(counters)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--output-root", type=Path, default=Path("data/exam_question_bank_review"))
    parser.add_argument("--asset-root", type=Path, default=Path("data/exam_question_bank_review/assets"))
    parser.add_argument("--state-glob", default="data/exam_question_bank_review/batch-state-v5-*.jsonl")
    parser.add_argument("--output-csv", type=Path, required=True)
    parser.add_argument("--import-id", default=str(uuid.uuid4()))
    args = parser.parse_args()

    if not re.fullmatch(r"[0-9a-fA-F-]{36}", args.import_id):
        parser.error("--import-id must be a UUID")
    repo_root = args.repo_root.resolve()
    records = read_completed_papers(repo_root, args.state_glob)
    if not records:
        raise SystemExit("no completed batch records found")
    rows, counters = build_rows(
        repo_root,
        records,
        (repo_root / args.output_root).resolve(),
        (repo_root / args.asset_root).resolve(),
        args.import_id,
    )
    output_csv = (repo_root / args.output_csv).resolve()
    output_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_csv.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    print(json.dumps({"import_id": args.import_id, "papers": len(records), **counters}, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
