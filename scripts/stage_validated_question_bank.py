#!/usr/bin/env python3
"""Stage validated SGExam review artifacts for a safe database merge.

The batch parser writes review JSON and source crops before database import. This
script validates each complete artifact, selects one version per practice paper,
and converts the selected papers into the CSV expected by
``question_bank_import_stage``. It never writes directly to PostgreSQL.
"""

from __future__ import annotations

import argparse
import copy
import csv
import hashlib
import json
import re
import shutil
import sys
import uuid
from collections import Counter
from pathlib import Path
from typing import Any
from sgexam_content_gates import CONTENT_GATE_VERSION


CSV_FIELDS = [
    "import_id", "practice_paper_id", "question_number", "question_type", "stem",
    "options_json", "answer_json", "answer_text", "source_text",
    "source_location_json", "assets_json", "page_start", "page_end",
    "extraction_method", "parser_version", "parse_status", "answer_status",
    "confidence", "quality_status", "review_provenance", "content_gate_version",
]
QUESTION_TYPE_MAP = {
    "single_choice": "mcq",
    "short_answer": "short_answer",
    "structured": "structured",
    "essay": "structured",
}
PARSER_PRIORITY = {"sgexam-high-accuracy-v5": 1, "sgexam-high-accuracy-v6": 2}
ASSET_NAME_PAGE_RE = re.compile(r"-p-(\d+)(?:\.|$)")


def load_validator() -> Any:
    """Load the validator shipped with the SGExam question-bank skill."""
    skill_scripts = Path.home() / ".codex" / "skills" / "sgexam-question-bank" / "scripts"
    sys.path.insert(0, str(skill_scripts))
    try:
        from validate_question_bank import validate_payload
    except ImportError as exc:  # pragma: no cover - environment diagnostic
        raise RuntimeError(f"cannot load SGExam validator from {skill_scripts}") from exc
    return validate_payload


def safe_asset_path(raw_path: Any, asset_root: Path) -> Path:
    relative = Path(str(raw_path))
    if relative.is_absolute() or ".." in relative.parts:
        raise ValueError(f"unsafe asset path: {raw_path}")
    resolved = (asset_root / relative).resolve()
    root_resolved = asset_root.resolve()
    if resolved != root_resolved and root_resolved not in resolved.parents:
        raise ValueError(f"asset escapes asset root: {raw_path}")
    return resolved


def asset_rows(
    question: dict[str, Any], asset_root: Path, source_page: int | None,
    asset_destination: Path | None, asset_prefix: str,
) -> list[dict[str, Any]]:
    assets: list[dict[str, Any]] = []
    for raw_path in question.get("assets") or []:
        path = str(raw_path)
        relative = Path(path)
        source_path = safe_asset_path(path, asset_root)
        digest = hashlib.sha256(source_path.read_bytes()).hexdigest()
        stored_path = Path(asset_prefix) / digest / relative
        if asset_destination is not None:
            destination = asset_destination / stored_path
            destination.parent.mkdir(parents=True, exist_ok=True)
            if destination.exists():
                if not destination.is_file() or destination.stat().st_size != source_path.stat().st_size:
                    raise ValueError(f"asset destination already contains a different file: {destination}")
            else:
                shutil.copy2(source_path, destination)
        match = ASSET_NAME_PAGE_RE.search(relative.name)
        page = int(match.group(1)) if match else (source_page or 0)
        assets.append({"type": "question_crop", "path": stored_path.as_posix(), "page": page, "bbox": []})
    return assets


def answer_has_content(answer: Any) -> bool:
    if not isinstance(answer, dict):
        return False
    if str(answer.get("value") or "").strip():
        return True
    parts = answer.get("parts")
    return isinstance(parts, list) and bool(parts)


def question_number(question: dict[str, Any], force_component: bool = False, occurrence: int = 1) -> str:
    source_number = str(question.get("source_question_number") or "").strip()
    section = re.sub(r"[^A-Za-z0-9_]+", "_", str(question.get("section") or "")).strip("_")
    if source_number and section and (force_component or occurrence > 1):
        suffix = f"-{occurrence}" if occurrence > 1 else ""
        return f"{source_number}-{section}{suffix}"
    if source_number:
        return source_number
    question_id = str(question.get("id") or "").strip()
    if not question_id:
        raise ValueError("question has neither source_question_number nor id")
    return question_id


def question_numbers(questions: list[dict[str, Any]]) -> list[str]:
    """Preserve legacy numeric keys and disambiguate repeated booklet numbers."""
    occurrences_by_base = Counter(
        str(question.get("source_question_number") or "").strip()
        for question in questions
        if str(question.get("source_question_number") or "").strip()
    )
    seen_by_base: Counter[tuple[str, str]] = Counter()
    result: list[str] = []
    for question in questions:
        base = str(question.get("source_question_number") or "").strip()
        if not base:
            result.append(f"{int(question['sequence'])}-task-{question_number(question)}")
            continue
        identity = (base, str(question.get("section") or "component"))
        seen_by_base[identity] += 1
        repeated = occurrences_by_base[base] > 1
        result.append(question_number(question, force_component=repeated, occurrence=seen_by_base[identity]))
    return result


def source_locations(source: dict[str, Any]) -> list[dict[str, Any]]:
    start = source.get("question_page")
    end = source.get("page_end") or start
    if start is None:
        return []
    return [{"page": page, "bbox": []} for page in range(int(start), int(end) + 1)]


def source_text(question: dict[str, Any], source: dict[str, Any]) -> str:
    text = str(source.get("source_text") or "")
    requirements = question.get("writing_requirements")
    if requirements:
        suffix = "Writing requirements: " + json.dumps(requirements, ensure_ascii=False, sort_keys=True)
        text = f"{text}\n{suffix}" if text else suffix
    return text


def answer_fields(question: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
    raw_answer = question.get("answer")
    answer = copy.deepcopy(raw_answer) if isinstance(raw_answer, dict) else {}
    if question.get("parts"):
        answer["question_parts"] = question["parts"]
    value = str(answer.get("value") or "").strip()
    raw_status = str(question.get("answer_status") or "")
    if answer_has_content(answer):
        status = "needs_review" if raw_status in {"partial", "unresolved"} else "extracted"
    elif raw_status in {"unresolved", "partial"}:
        status = "needs_review"
    else:
        status = "missing"
    return answer, value, status


def make_row(
    question: dict[str, Any], paper_id: int, parser_version: str,
    db_question_number: str, asset_root: Path, asset_destination: Path | None,
    asset_prefix: str, import_id: str,
) -> dict[str, str]:
    quality = str(question.get("quality_status") or "")
    if quality not in {"accepted", "review"}:
        raise ValueError(f"unsupported question quality {quality!r} for paper {paper_id}")
    # Parser acceptance is automatic extraction evidence, not a human review.
    quality = "review"
    source = question.get("source") or {}
    page_start = source.get("question_page")
    page_end = source.get("page_end") or page_start
    answer, answer_value, answer_status = answer_fields(question)
    for part in answer.get("parts") or []:
        if part.get("assets"):
            part["assets"] = [asset["path"] for asset in asset_rows(
                {"assets": part["assets"]}, asset_root, part.get("page"),
                asset_destination, asset_prefix,
            )]
    question_type = QUESTION_TYPE_MAP.get(str(question.get("type") or ""), "unknown")
    assets = asset_rows(
        question, asset_root, int(page_start) if page_start is not None else None,
        asset_destination, asset_prefix,
    )
    return {
        "import_id": import_id,
        "practice_paper_id": str(paper_id),
        "question_number": db_question_number,
        "question_type": question_type,
        "stem": str(question.get("stem") or ""),
        "options_json": json.dumps(question.get("options") or [], ensure_ascii=False),
        "answer_json": json.dumps(answer, ensure_ascii=False),
        "answer_text": answer_value,
        "source_text": source_text(question, source),
        "source_location_json": json.dumps(source_locations(source), ensure_ascii=False),
        "assets_json": json.dumps(assets, ensure_ascii=False),
        "page_start": "" if page_start is None else str(int(page_start)),
        "page_end": "" if page_end is None else str(int(page_end)),
        "extraction_method": str(question.get("extraction_method") or "ocr"),
        "parser_version": parser_version,
        "parse_status": "parsed" if quality == "accepted" else "needs_review",
        "answer_status": answer_status,
        "confidence": "",
        "quality_status": quality,
        "review_provenance": "automatic",
        "content_gate_version": CONTENT_GATE_VERSION,
    }


def validate_candidate(path: Path, asset_root: Path, validator: Any) -> tuple[dict[str, Any] | None, str | None]:
    try:
        before = path.stat().st_mtime_ns
        report = validator(path, asset_root, None, path.parent.name)
        after = path.stat().st_mtime_ns
    except (OSError, ValueError, TypeError) as exc:
        return None, f"validator error: {exc}"
    if before != after:
        return None, "artifact changed during validation"
    if not report.get("passed"):
        errors = report.get("errors") or ["validator rejected artifact"]
        return None, str(errors[0])
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        return None, f"cannot read artifact after validation: {exc}"
    if path.stat().st_mtime_ns != before:
        return None, "artifact changed during validation"
    if payload.get("parser_version") != "sgexam-high-accuracy-v6":
        return None, "legacy parser requires reprocessing; fallback is disabled"
    if (payload.get("quality_summary") or {}).get("quality_profile") != "strict":
        return None, "strict quality profile is required"
    if payload.get("content_gate_version") != CONTENT_GATE_VERSION:
        return None, "artifact predates current content gates; reprocessing required"
    return payload, None


def select_papers(
    source_roots: list[Path], validator: Any,
) -> tuple[dict[int, tuple[Path, Path, dict[str, Any], str]], Counter[str], Counter[str]]:
    selected: dict[int, tuple[Path, Path, dict[str, Any], str]] = {}
    counters: Counter[str] = Counter()
    rejects: Counter[str] = Counter()
    for root in source_roots:
        asset_root = root / "assets"
        asset_prefix = "sgexam-v6-live" if "v6" in root.name else "sgexam-v5"
        for path in sorted(root.glob("*/questions.json")):
            counters["artifacts"] += 1
            payload, reason = validate_candidate(path, asset_root, validator)
            if payload is None:
                counters["invalid_artifacts"] += 1
                rejects[reason or "invalid"] += 1
                continue
            parser_version = str(payload.get("parser_version") or "")
            paper_id = int((payload.get("exam") or {}).get("paper_id") or 0)
            if parser_version not in PARSER_PRIORITY or paper_id <= 0:
                counters["invalid_artifacts"] += 1
                rejects["unsupported parser version or paper id"] += 1
                continue
            counters[f"valid:{parser_version}"] += 1
            candidate = (path, asset_root, payload, asset_prefix)
            previous = selected.get(paper_id)
            if previous is None:
                selected[paper_id] = candidate
                continue
            previous_version = str(previous[2].get("parser_version") or "")
            if PARSER_PRIORITY[parser_version] > PARSER_PRIORITY[previous_version]:
                selected[paper_id] = candidate
                if parser_version.endswith("v6") and previous_version.endswith("v5"):
                    counters["v6_overrode_v5"] += 1
            elif PARSER_PRIORITY[parser_version] == PARSER_PRIORITY[previous_version] and path.stat().st_mtime_ns > previous[0].stat().st_mtime_ns:
                selected[paper_id] = candidate
                counters["newer_same_version_selected"] += 1
            else:
                counters["duplicate_valid_artifacts"] += 1
    counters["selected_papers"] = len(selected)
    return selected, counters, rejects


def build_rows(
    selected: dict[int, tuple[Path, Path, dict[str, Any], str]],
    asset_destination: Path | None,
    import_id: str,
) -> tuple[list[dict[str, str]], Counter[str]]:
    rows: list[dict[str, str]] = []
    counters: Counter[str] = Counter()
    for paper_id in sorted(selected):
        path, asset_root, payload, asset_prefix = selected[paper_id]
        questions = payload.get("questions") or []
        numbers: set[str] = set()
        for question, number in zip(questions, question_numbers(questions)):
            if number in numbers:
                raise ValueError(f"duplicate database question number {paper_id}/{number} in {path}")
            numbers.add(number)
            row = make_row(
                question, paper_id, str(payload["parser_version"]), number,
                asset_root, asset_destination, asset_prefix, import_id,
            )
            rows.append(row)
            counters["questions"] += 1
            counters[f"quality:{row['quality_status']}"] += 1
            counters[f"type:{row['question_type']}"] += 1
            counters["answered"] += answer_has_content(json.loads(row["answer_json"]))
            counters["asset_questions"] += row["assets_json"] != "[]"
    if not rows:
        raise ValueError("no validated questions selected")
    return rows, counters


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=Path, action="append", dest="source_roots")
    parser.add_argument("--output-csv", type=Path, required=True)
    parser.add_argument(
        "--asset-destination", type=Path,
        help="Copy or hard-link selected source crops under this canonical API asset root",
    )
    parser.add_argument("--import-id", default=str(uuid.uuid4()))
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", args.import_id):
        parser.error("--import-id must be a UUID")
    source_roots = args.source_roots or [
        Path("data/exam_question_bank_review"),
        Path("data/exam_question_bank_review_v6_live"),
    ]
    source_roots = [root.resolve() for root in source_roots]
    for root in source_roots:
        if not root.is_dir():
            parser.error(f"source root does not exist: {root}")
    selected, counters, rejects = select_papers(source_roots, load_validator())
    asset_destination = args.asset_destination.resolve() if args.asset_destination else None
    if asset_destination is not None:
        asset_destination.mkdir(parents=True, exist_ok=True)
    rows, row_counters = build_rows(selected, asset_destination, args.import_id)
    output_csv = args.output_csv.resolve()
    output_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_csv.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    summary = {
        "import_id": args.import_id,
        "source_roots": [str(root) for root in source_roots],
        "validation": dict(counters),
        "rows": dict(row_counters),
        "top_rejection_reasons": rejects.most_common(10),
        "output_csv": str(output_csv),
    }
    print(json.dumps(summary, ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
