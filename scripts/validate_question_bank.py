#!/usr/bin/env python3
"""Validate SGExam question-bank artifacts and regression expectations."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def expected_numbers(spec: Any) -> list[int]:
    if isinstance(spec, list):
        return [int(value) for value in spec]
    if isinstance(spec, dict) and "start" in spec and "end" in spec:
        return list(range(int(spec["start"]), int(spec["end"]) + 1))
    raise ValueError(f"invalid section number specification: {spec!r}")


def add_issue(report: dict[str, Any], level: str, message: str) -> None:
    report[level].append(message)


NUMERIC_CHOICE_VALUE = re.compile(r"^\s*\(?([0-9]+)\)?\s*$")


def has_answer_content(answer: Any, allow_part_answers: bool = False) -> bool:
    """Return whether an answer has a scalar value or one or more part answers."""
    if not isinstance(answer, dict):
        return False
    if str(answer.get("value") or "").strip():
        return True
    parts = answer.get("parts")
    return allow_part_answers and isinstance(parts, list) and bool(parts) and all(
        isinstance(part, dict)
        and (
            str(part.get("value") or "").strip()
            or (
                bool(part.get("requires_image"))
                and isinstance(part.get("assets"), list)
                and bool(part["assets"])
            )
        )
        for part in parts
    )


def numeric_choice_value(value: Any) -> str | None:
    """Return a canonical numeric option key for a plain numeric answer value."""
    match = NUMERIC_CHOICE_VALUE.match(str(value or ""))
    return str(int(match.group(1))) if match else None


def validate_payload(
    json_path: Path,
    asset_root: Path,
    expected: dict[str, Any] | None,
    name: str,
) -> dict[str, Any]:
    report: dict[str, Any] = {
        "name": name,
        "path": str(json_path),
        "errors": [],
        "warnings": [],
        "metrics": {},
    }
    if not json_path.is_file():
        add_issue(report, "errors", "questions.json is missing")
        return report
    try:
        payload = load_json(json_path)
    except (OSError, json.JSONDecodeError) as exc:
        add_issue(report, "errors", f"cannot read valid JSON: {exc}")
        return report
    if not isinstance(payload, dict):
        add_issue(report, "errors", "top-level JSON must be an object")
        return report
    is_v6 = payload.get("parser_version") == "sgexam-high-accuracy-v6"
    strict_v6 = is_v6 and (payload.get("quality_summary") or {}).get("quality_profile") == "strict"

    questions = payload.get("questions")
    if not isinstance(questions, list) or not questions:
        add_issue(report, "errors", "questions must be a non-empty list")
        return report
    review_items = payload.get("review_items") or []
    if not isinstance(review_items, list):
        add_issue(report, "errors", "review_items must be a list")
        review_items = []

    ids = [str(question.get("id", "")) for question in questions if isinstance(question, dict)]
    sequences = [question.get("sequence") for question in questions if isinstance(question, dict)]
    duplicate_ids = sorted(value for value, count in Counter(ids).items() if value and count > 1)
    if "" in ids:
        add_issue(report, "errors", "one or more questions have an empty id")
    if duplicate_ids:
        add_issue(report, "errors", f"duplicate question ids: {duplicate_ids}")
    if sequences != list(range(1, len(questions) + 1)):
        add_issue(report, "errors", "question sequence must be contiguous and ordered from 1")

    source_page_count = int((payload.get("exam") or {}).get("source_pages") or 0)
    answered_count = 0
    review_question_count = 0
    asset_question_count = 0
    missing_answer_ids: list[str] = []
    missing_source_answer_ids: list[str] = []
    unresolved_answer_ids: list[str] = []
    sections: defaultdict[str, list[int]] = defaultdict(list)
    questions_by_section_number: dict[tuple[str, int], dict[str, Any]] = {}
    section_number_ids: defaultdict[tuple[str, int], list[str]] = defaultdict(list)

    for index, question in enumerate(questions, start=1):
        if not isinstance(question, dict):
            add_issue(report, "errors", f"question {index} is not an object")
            continue
        question_id = str(question.get("id") or f"sequence-{index}")
        section = str(question.get("section") or "")
        raw_source_number = question.get("source_question_number")
        if raw_source_number is None:
            # v6 adds genuinely unnumbered tasks (for example, composition
            # prompts). Their section and required ID form the stable task
            # identity; source.printed_question_number may legitimately be null.
            if is_v6:
                if not section or not str(question.get("id") or "").strip():
                    add_issue(report, "errors", f"{question_id}: unnumbered task requires a stable section and id")
                source_number = None
            else:
                add_issue(report, "errors", f"{question_id}: invalid source_question_number")
                continue
        else:
            try:
                source_number = int(raw_source_number)
            except (TypeError, ValueError):
                add_issue(report, "errors", f"{question_id}: invalid source_question_number")
                continue
        if source_number is not None:
            sections[section].append(source_number)
            questions_by_section_number[(section, source_number)] = question
            section_number_ids[(section, source_number)].append(question_id)
        stem = str(question.get("stem") or "").strip()
        if not stem:
            add_issue(report, "errors", f"{question_id}: empty stem")
        question_type = str(question.get("type") or "")
        options = question.get("options") or []
        if payload.get("content_gate_version") and not question.get("assets"):
            add_issue(report, "errors", f"{question_id}: content-gated output requires source imagery")
        if question.get("expected_option_count") == 4 and question_type != "single_choice":
            add_issue(report, "errors", f"{question_id}: declared four-choice question cannot be another type")
        if payload.get("content_gate_version") and question.get("visual_review_required"):
            if not question.get("assets"):
                add_issue(report, "errors", f"{question_id}: visual review requires source assets")
            if question.get("quality_status") == "accepted" and question.get("review_provenance") != "human":
                add_issue(report, "errors", f"{question_id}: visual transcription lacks human verification")
        if question_type == "single_choice" and (not isinstance(options, list) or len(options) < 2):
            add_issue(report, "errors", f"{question_id}: single_choice requires at least two options")
        option_keys = {
            str(option.get("key"))
            for option in options
            if isinstance(option, dict) and option.get("key") is not None
        }
        declared_option_count = question.get("expected_option_count")
        if strict_v6 and declared_option_count is not None:
            try:
                expected_option_count = int(declared_option_count)
            except (TypeError, ValueError):
                add_issue(report, "errors", f"{question_id}: invalid expected_option_count")
            else:
                if expected_option_count < 0:
                    add_issue(report, "errors", f"{question_id}: invalid expected_option_count")
                elif len(options) != expected_option_count:
                    add_issue(
                        report,
                        "errors",
                        f"{question_id}: expected_option_count={expected_option_count}, got {len(options)} options",
                    )
        answer = question.get("answer")
        if is_v6 and isinstance(answer, dict) and "parts" in answer:
            answer_parts = answer["parts"]
            if not isinstance(answer_parts, list):
                add_issue(report, "errors", f"{question_id}: answer.parts must be a list")
            else:
                part_labels: set[str] = set()
                parent_identity = str(source_number) if source_number is not None else question_id
                for part_index, part in enumerate(answer_parts, start=1):
                    part_prefix = f"{question_id}: answer part {part_index}"
                    if not isinstance(part, dict):
                        add_issue(report, "errors", f"{part_prefix} must be an object")
                        continue
                    label = str(part.get("label") or "").strip()
                    if not label:
                        add_issue(report, "errors", f"{part_prefix}: missing label")
                    elif label.casefold() in part_labels:
                        add_issue(
                            report,
                            "errors",
                            f"{question_id}: duplicate answer part label {label!r} for parent {parent_identity}",
                        )
                    else:
                        part_labels.add(label.casefold())
                    page_value = part.get("page")
                    try:
                        part_page = int(page_value)
                    except (TypeError, ValueError):
                        add_issue(report, "errors", f"{part_prefix}: invalid page")
                    else:
                        if source_page_count and not 1 <= part_page <= source_page_count:
                            add_issue(report, "errors", f"{part_prefix}: page is outside the PDF")
                    part_assets = part.get("assets") or []
                    if not isinstance(part_assets, list):
                        add_issue(report, "errors", f"{part_prefix}: assets must be a list")
                        part_assets = []
                    if part.get("requires_image") is True and not part_assets:
                        add_issue(report, "errors", f"{part_prefix}: requires_image needs an asset")
                    for asset in part_assets:
                        asset_path = asset_root / str(asset)
                        if not asset_path.is_file():
                            add_issue(report, "errors", f"{part_prefix}: missing asset {asset_path}")
        if has_answer_content(answer, allow_part_answers=is_v6):
            answered_count += 1
            answer_option = answer.get("option")
            if answer_option is not None and str(answer_option) not in option_keys:
                add_issue(report, "errors", f"{question_id}: answer option is absent from options")
            numeric_value = numeric_choice_value(answer.get("value"))
            if strict_v6 and question_type == "single_choice" and numeric_value is not None:
                numeric_option_keys = {
                    numeric_key
                    for key in option_keys
                    if (numeric_key := numeric_choice_value(key)) is not None
                }
                if numeric_value not in numeric_option_keys:
                    add_issue(report, "errors", f"{question_id}: numeric answer value is absent from options")
        else:
            missing_answer_ids.append(question_id)
            answer_status = str(question.get("answer_status") or "")
            if answer_status == "missing_source":
                missing_source_answer_ids.append(question_id)
            elif answer_status == "unresolved":
                unresolved_answer_ids.append(question_id)

        source = question.get("source") or {}
        for key in ("question_page", "page_end"):
            value = source.get(key)
            if value is None:
                add_issue(report, "errors", f"{question_id}: missing source {key}")
                continue
            try:
                page_number = int(value)
            except (TypeError, ValueError):
                add_issue(report, "errors", f"{question_id}: invalid source {key}")
                continue
            if source_page_count and not 1 <= page_number <= source_page_count:
                add_issue(report, "errors", f"{question_id}: source {key} is outside the PDF")
        for value in source.get("answer_sheet_pages") or []:
            try:
                page_number = int(value)
            except (TypeError, ValueError):
                add_issue(report, "errors", f"{question_id}: invalid answer page")
                continue
            if source_page_count and not 1 <= page_number <= source_page_count:
                add_issue(report, "errors", f"{question_id}: answer page is outside the PDF")

        quality_status = str(question.get("quality_status") or "")
        assets = question.get("assets") or []
        if quality_status != "accepted":
            review_question_count += 1
            if not assets:
                add_issue(report, "errors", f"{question_id}: review question has no source asset")
        if assets:
            asset_question_count += 1
        for asset in assets:
            asset_path = asset_root / str(asset)
            if not asset_path.is_file():
                add_issue(report, "errors", f"{question_id}: missing asset {asset_path}")

    duplicate_section_numbers = {
        f"{section}:{number}": ids
        for (section, number), ids in sorted(section_number_ids.items())
        if len(ids) > 1
    }
    if strict_v6 and duplicate_section_numbers:
        add_issue(report, "errors", f"duplicate section/source question numbers: {duplicate_section_numbers}")

    metrics = {
        "question_count": len(questions),
        "answered_count": answered_count,
        "review_question_count": review_question_count,
        "review_item_count": len(review_items),
        "asset_question_count": asset_question_count,
        "duplicate_id_count": len(duplicate_ids),
        "duplicate_section_source_number_count": len(duplicate_section_numbers) if is_v6 else 0,
        "missing_answer_ids": missing_answer_ids,
        "missing_source_answer_ids": missing_source_answer_ids,
        "unresolved_answer_ids": unresolved_answer_ids,
        "section_question_counts": {key: len(value) for key, value in sorted(sections.items())},
    }
    report["metrics"] = metrics

    quality_summary = payload.get("quality_summary")
    if not isinstance(quality_summary, dict):
        add_issue(report, "warnings", "quality_summary is missing")
    else:
        for key in (
            "question_count",
            "answered_count",
            "review_question_count",
            "review_item_count",
            "asset_question_count",
            "duplicate_id_count",
        ):
            if quality_summary.get(key) != metrics[key]:
                add_issue(report, "errors", f"quality_summary.{key} does not match computed value")
        if quality_summary.get("structural_gate_passed") is not True:
            add_issue(report, "errors", "quality_summary.structural_gate_passed is not true")
        if is_v6 and quality_summary.get("answered_bank_ready") is True:
            readiness_failures: list[str] = []
            if missing_answer_ids:
                readiness_failures.append(f"missing answers {missing_answer_ids}")
            if review_question_count:
                readiness_failures.append(f"review questions={review_question_count}")
            if report["errors"]:
                readiness_failures.append("validation errors are present")
            if readiness_failures:
                add_issue(
                    report,
                    "errors",
                    "quality_summary.answered_bank_ready cannot be true: " + "; ".join(readiness_failures),
                )
    if not payload.get("parser_version"):
        add_issue(report, "warnings", "parser_version is missing")

    if expected:
        expected_parser_version = expected.get("parser_version")
        if expected_parser_version and payload.get("parser_version") != expected_parser_version:
            add_issue(
                report,
                "errors",
                f"expected parser_version={expected_parser_version}, got {payload.get('parser_version')}",
            )
        for key in ("question_count", "answered_count", "review_item_count"):
            if key in expected and int(expected[key]) != metrics[key]:
                add_issue(report, "errors", f"expected {key}={expected[key]}, got {metrics[key]}")
        expected_missing = sorted(str(value) for value in expected.get("missing_answer_ids", []))
        if expected_missing and expected_missing != sorted(missing_answer_ids):
            add_issue(report, "errors", f"expected missing answers {expected_missing}, got {sorted(missing_answer_ids)}")
        for section, specification in (expected.get("section_numbers") or {}).items():
            wanted = expected_numbers(specification)
            actual = sections.get(section, [])
            if actual != wanted:
                add_issue(report, "errors", f"section {section} expected numbers {wanted}, got {actual}")
        unexpected_sections = sorted(set(sections) - set((expected.get("section_numbers") or {}).keys()))
        if unexpected_sections:
            add_issue(report, "errors", f"unexpected sections: {unexpected_sections}")
        for rule in expected.get("context_rules") or []:
            section = str(rule["section"])
            required_token = str(rule.get("required_token") or "")
            for number in range(int(rule["start"]), int(rule["end"]) + 1):
                question = questions_by_section_number.get((section, number))
                if question is None:
                    add_issue(report, "errors", f"context rule cannot find {section} question {number}")
                    continue
                stem = str(question.get("stem") or "")
                if required_token and required_token not in stem:
                    add_issue(report, "errors", f"{section} question {number} lacks {required_token!r} context marker")
                if "option_count" in rule:
                    actual_count = len(question.get("options") or [])
                    if actual_count != int(rule["option_count"]):
                        add_issue(
                            report,
                            "errors",
                            f"{section} question {number} expected {rule['option_count']} options, got {actual_count}",
                        )
                if "type" in rule and question.get("type") != rule["type"]:
                    add_issue(
                        report,
                        "errors",
                        f"{section} question {number} expected type={rule['type']}, got {question.get('type')}",
                    )
                if "part_count" in rule and len(question.get("parts") or []) != int(rule["part_count"]):
                    add_issue(
                        report,
                        "errors",
                        f"{section} question {number} expected {rule['part_count']} parts, got {len(question.get('parts') or [])}",
                    )
                forbidden_token = str(rule.get("forbidden_token") or "")
                if forbidden_token and forbidden_token in stem:
                    add_issue(report, "errors", f"{section} question {number} contains forbidden token {forbidden_token!r}")
                if "option_texts" in rule:
                    actual_texts = [str(option.get("text") or "") for option in question.get("options") or []]
                    expected_texts = [str(value) for value in rule["option_texts"]]
                    if actual_texts != expected_texts:
                        add_issue(
                            report,
                            "errors",
                            f"{section} question {number} option texts differ from the regression baseline",
                        )

    report["passed"] = not report["errors"]
    return report


def manifest_targets(
    manifest_path: Path,
    repo_root: Path,
    output_override: Path | None,
    asset_override: Path | None,
) -> list[tuple[str, Path, Path, dict[str, Any]]]:
    manifest = load_json(manifest_path)
    output_root = output_override or repo_root / str(manifest.get("output_root") or "data/exam_question_bank_review")
    asset_root = asset_override or repo_root / str(manifest.get("asset_root") or output_root / "assets")
    result = []
    parser_version = manifest.get("parser_version")
    for paper in manifest.get("papers") or []:
        stem = str(paper["pdf_stem"])
        expected = dict(paper.get("expected") or {})
        if parser_version:
            expected["parser_version"] = parser_version
        result.append(
            (
                str(paper.get("name") or stem),
                output_root / stem / "questions.json",
                asset_root,
                expected,
            )
        )
    return result


def main() -> int:
    skill_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("targets", nargs="*", type=Path, help="questions.json files or their parent directories")
    parser.add_argument("--repo-root", type=Path, default=Path.cwd())
    parser.add_argument("--manifest", type=Path, default=skill_root / "references" / "regression-corpus.json")
    parser.add_argument("--output-root", type=Path)
    parser.add_argument("--asset-root", type=Path)
    parser.add_argument("--json", action="store_true", dest="json_output")
    args = parser.parse_args()

    repo_root = args.repo_root.resolve()
    targets: list[tuple[str, Path, Path, dict[str, Any] | None]] = []
    if args.targets:
        for target in args.targets:
            resolved = target.resolve()
            json_path = resolved / "questions.json" if resolved.is_dir() else resolved
            asset_root = args.asset_root.resolve() if args.asset_root else json_path.parent.parent / "assets"
            targets.append((json_path.parent.name, json_path, asset_root, None))
    else:
        targets.extend(manifest_targets(args.manifest.resolve(), repo_root, args.output_root, args.asset_root))

    reports = [validate_payload(path, asset_root, expected, name) for name, path, asset_root, expected in targets]
    passed = all(report.get("passed") for report in reports)
    if args.json_output:
        print(json.dumps({"passed": passed, "reports": reports}, ensure_ascii=False, indent=2))
    else:
        for report in reports:
            status = "PASS" if report.get("passed") else "FAIL"
            metrics = report.get("metrics") or {}
            print(
                f"{status} {report['name']} questions={metrics.get('question_count', 0)} "
                f"answers={metrics.get('answered_count', 0)} reviews={metrics.get('review_question_count', 0)} "
                f"review_items={metrics.get('review_item_count', 0)}"
            )
            for message in report["errors"]:
                print(f"  ERROR: {message}")
            for message in report["warnings"]:
                print(f"  WARNING: {message}")
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
