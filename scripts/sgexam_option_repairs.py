"""Geometry-backed repairs for damaged numbered multiple-choice options."""

from __future__ import annotations

import re
from statistics import median
from typing import Any, Iterable

from import_sgexam_question_bank import Line, PageText, clean_line


NUMERIC_KEYS = ["1", "2", "3", "4"]
WORD_RE = re.compile(r"^[A-Za-z]+(?:[ '\u2019-][A-Za-z]+)*$")


def repair_options(
    question: dict[str, Any], lines: Iterable[Line], page: PageText, number: int
) -> None:
    """Restore a missing numeric choice only when page geometry proves its row.

    The repair is deliberately narrower than generic option recovery.  It
    applies when an otherwise numeric three-choice run has source blocks that
    prove four aligned text rows beside one vertical marker band.
    Alphabetic shared-choice lists and other non-numeric option types are left
    untouched.  A plausible but unproven missing fourth choice stays reviewable
    with a machine-readable diagnostic instead of being invented.
    """
    options = question.get("options_json") or []
    keys = [str(option.get("key", "")) for option in options if isinstance(option, dict)]
    if keys and any(key not in NUMERIC_KEYS for key in keys):
        return
    if keys != NUMERIC_KEYS[:3]:
        return
    if not page.render_size or not _has_numeric_instruction(page.text, question):
        _mark_unresolved(question, "missing_numeric_option_without_numeric_instruction")
        return

    known = {clean_line(str(option.get("text", ""))).casefold() for option in options}
    line_list = list(lines)
    source_rows = _aligned_source_rows(page, known, line_list)
    if not source_rows or not _has_marker_band(page, source_rows, _line_bounds(line_list)):
        _mark_unresolved(question, "missing_numeric_option_without_aligned_source_rows")
        return

    question["options_json"] = [
        {"key": key, "text": text}
        for key, text in zip(NUMERIC_KEYS, source_rows)
    ]
    missing = source_rows[0]
    question["stem"] = _remove_trailing_option(str(question.get("stem") or ""), missing)
    question["quality_status"] = "review"
    question["parse_status"] = "needs_review"
    question["option_repair_diagnostic"] = "repaired_numeric_option_alignment"


def _has_numeric_instruction(text: str, question: dict[str, Any]) -> bool:
    if question.get("expected_option_count") == 4:
        return True
    return bool(re.search(
        r"\b(?:answer|choice)\b.{0,80}\(?\s*1\s*,\s*2\s*,\s*3\s*(?:,|or)\s*4\s*\)?",
        text,
        re.IGNORECASE | re.DOTALL,
    ))


def _aligned_source_rows(page: PageText, known: set[str], lines: list[Line]) -> list[str] | None:
    if not known or not page.render_size:
        return None
    bounds = _line_bounds(lines)
    blocks = [block for block in page.blocks if block.box and _source_word(block.text)]
    if bounds:
        blocks = [
            block for block in blocks
            if bounds[0] - 8 <= float(block.box[1]) <= bounds[1] + 8
        ]
    known_blocks = [block for block in blocks if _source_word(block.text).casefold() in known]
    if len(known_blocks) != 3:
        return None
    width, _ = page.render_size
    lefts = [float(block.box[0]) for block in known_blocks]
    target_left = median(lefts)
    first_top = min(float(block.box[1]) for block in known_blocks)
    last_bottom = max(float(block.box[3]) for block in known_blocks)
    max_height = max(float(block.box[3]) - float(block.box[1]) for block in known_blocks)
    rows = [
        block
        for block in blocks
        if abs(float(block.box[0]) - target_left) <= width * 0.035
        and first_top - max(32.0, max_height * 1.5) <= float(block.box[1])
        and float(block.box[3]) <= last_bottom + max(32.0, max_height * 1.5)
        and (bounds is None or bounds[0] - 8 <= float(block.box[1]) <= bounds[1] + 8)
    ]
    rows.sort(key=lambda block: (float(block.box[1]), float(block.box[0])))
    texts = [_source_word(block.text) for block in rows]
    if len(texts) != 4 or len({text.casefold() for text in texts}) != 4:
        return None
    if set(text.casefold() for text in texts[1:]) != known:
        return None
    return texts


def _line_bounds(lines: list[Line]) -> tuple[float, float] | None:
    boxes = [line.box for line in lines if line.box]
    if not boxes:
        return None
    return (min(float(box[1]) for box in boxes), max(float(box[3]) for box in boxes))


def _source_word(value: str) -> str:
    value = clean_line(value)
    match = re.search(r"([A-Za-z]+(?:[ '\u2019-][A-Za-z]+)*)$", value)
    if not match:
        return ""
    word = clean_line(match.group(1))
    return word if WORD_RE.fullmatch(word) else ""


def _has_marker_band(
    page: PageText, rows: list[str], bounds: tuple[float, float] | None
) -> bool:
    matching = [
        block for block in page.blocks
        if block.box
        and _source_word(block.text) in rows
        and (bounds is None or bounds[0] - 8 <= float(block.box[1]) <= bounds[1] + 8)
    ]
    if len(matching) != 4:
        return False
    first_top = min(float(block.box[1]) for block in matching)
    last_bottom = max(float(block.box[3]) for block in matching)
    first_left = min(float(block.box[0]) for block in matching)
    for block in page.blocks:
        if (
            not block.box
            or block.confidence is None
            or block.confidence >= 0.5
            or (bounds is not None and not (bounds[0] - 8 <= float(block.box[1]) <= bounds[1] + 8))
        ):
            continue
        left, top, right, bottom = (float(value) for value in block.box[:4])
        if right < first_left and top <= first_top + 10 and bottom >= last_bottom - 10:
            return True
    return False


def _remove_trailing_option(stem: str, option: str) -> str:
    return re.sub(rf"(?:\s|\n)+{re.escape(option)}\s*$", "", stem).strip()


def _mark_unresolved(question: dict[str, Any], code: str) -> None:
    question["quality_status"] = "review"
    question["parse_status"] = "needs_review"
    question["option_repair_diagnostic"] = code
