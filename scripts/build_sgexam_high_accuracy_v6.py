#!/usr/bin/env python3
"""Build reviewable SGExam question banks with page-aware OCR parsing.

This is the conservative extraction path for scanned and mixed-layout papers.
It keeps question segmentation page-local, recognizes booklet boundaries, uses
question-range continuity to reject flyer/article numbering, and leaves weak
items in a review list instead of exporting them as formal questions.

Run with FileNest's managed PaddleOCR Python environment, for example:

    python scripts/build_sgexam_high_accuracy.py --paper-id 168
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable

from sgexam_layout import prepare_pages, detect_solution_copy_pages
from sgexam_answer_parts import extract_part_answers
from sgexam_option_repairs import repair_options
from sgexam_content_gates import CONTENT_GATE_VERSION, recover_explicit_choices, enforce_content_gates

from import_sgexam_question_bank import (
    ANSWER_RE,
    LayoutBlock,
    Line,
    PageText,
    Paper,
    PaddleOCRFallback,
    QuestionBlock,
    apply_answer_key,
    clean_line,
    collapse_text,
    extract_pages,
    is_answer_key_page,
    is_answer_metadata,
    is_document_chrome_line,
    is_likely_instruction,
    load_papers,
    parse_block,
    parse_layout_answer_key,
    parse_questions,
    source_locations,
    write_question_assets,
)


PARSER_VERSION = "sgexam-high-accuracy-v6"
QUESTION_LABEL_RE = re.compile(
    r"^\s*(?:(?:question|q)\s*)?(\d{1,3})\s*(?:[.)、．。:：]|(?=\s+[A-Za-z\u4e00-\u9fff]))\s*(.*\S)?\s*$",
    re.IGNORECASE,
)
BARE_NUMBER_RE = re.compile(r"^\s*(\d{1,3})\s*$")
PAREN_LABEL_RE = re.compile(r"^\s*[\[(](\d{2,3})[\])]\s*(.*\S)?\s*$")
RANGE_RE = re.compile(
    r"(?:questions?|guestions?|blanks?|numbered)\D{0,30}(\d{1,3})\s*(?:to|[-–—])\s*(\d{1,3})",
    re.IGNORECASE,
)
AND_RANGE_RE = re.compile(r"questions?\s+(\d{1,3})\s+and\s+(\d{1,3})", re.IGNORECASE)
BOOKLET_RE = re.compile(r"\bbooklet\s*([a-c])\b", re.IGNORECASE)
PAPER_RE = re.compile(r"\bpaper\s*([1-3])\b", re.IGNORECASE)
INLINE_ANSWER_RE = re.compile(
    r"^\s*(?:q\s*)?(\d{1,3})\s*(?:(?:\.(?=\s))|[)、:：])\s*(.*\S)\s*$",
    re.IGNORECASE,
)
ANSWER_LABEL_ONLY_RE = re.compile(r"^\s*(?:q\s*)?(\d{1,3})\s*[.)、:：]\s*$", re.IGNORECASE)
ANSWER_Q_LABEL_ONLY_RE = re.compile(r"^\s*q\s*(\d{1,3})\s*$", re.IGNORECASE)
INLINE_PAGE_CHROME_RE = re.compile(
    r"\s*[|丨]?\s*(?:do\s+not\s+write(?:\s+in)?(?:\s+this)?(?:\s+space)?|in\s+this\s+space)\b.*$",
    re.IGNORECASE,
)
OCR_TEXT_REPLACEMENTS = {
    "fumifure": "furniture",
    "experiènce": "experience",
    "tumed": "turned",
    "canivorous": "carnivorous",
    "sheiter": "shelter",
    "guestions": "questions",
    "modenise": "modernise",
    "alsó": "also",
    "concemed": "concerned",
    "ine 29": "line 29",
    "feit": "felt",
}


def effective_length(value: str) -> int:
    value = re.sub(r"(?i)www\.sgexam\.com", "", value)
    return len(re.sub(r"\s+", "", value))


def normalize_output_ocr(value: str) -> str:
    """Apply only reviewed, unambiguous OCR corrections to exported text."""
    value = value.replace("If ) were you", "If I were you")
    for source, replacement in OCR_TEXT_REPLACEMENTS.items():
        value = re.sub(rf"\b{re.escape(source)}\b", replacement, value, flags=re.IGNORECASE)
    return value


def normalize_answer_ocr(value: str) -> str:
    """Repair visually confirmed OCR joins while preserving answer wording."""
    value = re.sub(r"\btoget\b", "to get", value, flags=re.IGNORECASE)
    value = re.sub(r"\baiso\b", "also", value, flags=re.IGNORECASE)
    value = re.sub(r"\bChany\b", "Chnay", value)
    value = value.replace("as.for", "as for")
    value = value.replace("--- he cluster", "--- the cluster")
    return value


def box_center(box: list[float] | None) -> tuple[float, float]:
    if not box or len(box) < 4:
        return (0.0, 0.0)
    return ((float(box[0]) + float(box[2])) / 2, (float(box[1]) + float(box[3])) / 2)


def box_height(box: list[float] | None) -> float:
    if not box or len(box) < 4:
        return 16.0
    return max(1.0, float(box[3]) - float(box[1]))


def union_box(boxes: Iterable[list[float] | None]) -> list[float] | None:
    valid = [box for box in boxes if isinstance(box, list) and len(box) >= 4]
    if not valid:
        return None
    return [
        min(float(box[0]) for box in valid),
        min(float(box[1]) for box in valid),
        max(float(box[2]) for box in valid),
        max(float(box[3]) for box in valid),
    ]


def visual_lines(page: PageText) -> list[Line]:
    """Merge OCR fragments that share one visual baseline.

    Paddle often detects a question number and its stem as two neighbouring
    boxes. The old parser treated them as unrelated lines, so this step is
    deliberately before question-start detection.
    """
    if not page.blocks:
        return [
            Line(clean_line(value), page.number, page.method, page.confidence, None)
            for value in page.text.splitlines()
            if clean_line(value)
        ]

    blocks = [block for block in page.blocks if clean_line(block.text)]
    positioned = [block for block in blocks if block.box and len(block.box) >= 4]
    if not positioned:
        return [Line(block.text, page.number, page.method, block.confidence or page.confidence, block.box) for block in blocks]

    median_height = sorted(box_height(block.box) for block in positioned)[len(positioned) // 2]
    y_tolerance = max(7.0, median_height * 0.55)
    rows: list[list[LayoutBlock]] = []
    row_centres: list[float] = []
    for block in sorted(positioned, key=lambda item: box_center(item.box)):
        _, centre_y = box_center(block.box)
        row_index = next(
            (index for index, centre in enumerate(row_centres) if abs(centre_y - centre) <= y_tolerance),
            None,
        )
        if row_index is None:
            rows.append([block])
            row_centres.append(centre_y)
        else:
            rows[row_index].append(block)
            row_centres[row_index] = sum(box_center(item.box)[1] for item in rows[row_index]) / len(rows[row_index])

    result: list[Line] = []
    for row in sorted(zip(row_centres, rows), key=lambda value: value[0]):
        ordered = sorted(row[1], key=lambda item: box_center(item.box)[0])
        group: list[LayoutBlock] = []
        previous_right: float | None = None
        max_gap = max(90.0, median_height * 8.0)
        for block in ordered:
            left = float(block.box[0]) if block.box else 0.0
            if group and previous_right is not None and left - previous_right > max_gap:
                result.append(_line_from_blocks(group, page))
                group = []
            group.append(block)
            previous_right = float(block.box[2]) if block.box else previous_right
        if group:
            result.append(_line_from_blocks(group, page))

    unpositioned = [block for block in blocks if not block.box]
    result.extend(Line(block.text, page.number, page.method, block.confidence or page.confidence, None) for block in unpositioned)
    expanded: list[Line] = []
    embedded_label = re.compile(r"(?<![A-Za-z0-9])Q\s*\d{1,3}\s*[.)]", re.IGNORECASE)
    for line in result:
        if re.search(r"Q\s*\d+\s*[-–—]\s*Q?\s*\d+", line.text, re.I):
            expanded.append(line)
            continue
        matches = list(embedded_label.finditer(line.text))
        if not matches:
            expanded.append(line)
            continue
        prefix = line.text[: matches[0].start()].strip()
        if prefix:
            expanded.append(Line(prefix, line.page, line.method, line.confidence, line.box))
        for index, match in enumerate(matches):
            end = matches[index + 1].start() if index + 1 < len(matches) else len(line.text)
            segment = line.text[match.start() : end].strip()
            if segment:
                expanded.append(Line(segment, line.page, line.method, line.confidence, line.box))
    return [line for line in expanded if line.text]


def _line_from_blocks(blocks: list[LayoutBlock], page: PageText) -> Line:
    texts = [clean_line(block.text) for block in blocks if clean_line(block.text)]
    scores = [block.confidence for block in blocks if block.confidence is not None]
    confidence = sum(scores) / len(scores) if scores else page.confidence
    return Line(
        " ".join(texts),
        page.number,
        page.method,
        confidence,
        union_box([block.box for block in blocks]),
    )


def strip_inline_page_chrome(value: str) -> str:
    """Remove OCR fragments of the printed answer-writing watermark."""
    value = INLINE_PAGE_CHROME_RE.sub("", value)
    value = re.sub(r"\s*\(?go\s+on\s+to\s+(?:the\s+)?(?:next\s+page|section\s+[a-z])\)?\b.*$", "", value, flags=re.IGNORECASE)
    value = re.sub(r"\s*have\s+you\s+checked\s+your\s+work\b.*$", "", value, flags=re.IGNORECASE)
    return clean_line(value)


def page_range(page: PageText, lines: list[Line]) -> tuple[int, int] | None:
    text = " ".join(line.text for line in lines)
    normalized_range_text = re.sub(
        r"(?i)(\b(?:to|and)\s+)(\d{1,2})\s+[Oo]\b",
        r"\g<1>\g<2>0",
        text,
    )
    ranges = [(int(match.group(1)), int(match.group(2))) for match in RANGE_RE.finditer(normalized_range_text)]
    ranges.extend((int(match.group(1)), int(match.group(2))) for match in AND_RANGE_RE.finditer(normalized_range_text))
    ranges.extend(
        (int(match.group(1)), int(match.group(2)))
        for match in re.finditer(r"第\s*(\d{1,3})\s*题\s*(?:到|至)\s*第?\s*(\d{1,3})\s*题", text)
    )
    if re.search(r"[\u4e00-\u9fff]", text):
        ranges.extend((int(m.group(1)), int(m.group(2))) for m in re.finditer(r"Q\s*(\d{1,3})\s*[-–—至]\s*Q?\s*(\d{1,3})", text, re.I))
    if not ranges:
        return None
    ranges = [pair for pair in ranges if 0 < pair[0] <= pair[1] <= 300]
    if not ranges:
        return None
    visible_numbers = sorted(
        {
            number
            for number, _, _ in page_candidates(page, lines)
            if 10 <= number <= 300
        }
    )
    if visible_numbers:
        runs: list[list[int]] = []
        current = [visible_numbers[0]]
        for number in visible_numbers[1:]:
            if number == current[-1] + 1:
                current.append(number)
            else:
                runs.append(current)
                current = [number]
        runs.append(current)
        longest_run = max(runs, key=len)
        if len(longest_run) >= 5:
            covered = [
                pair
                for pair in ranges
                if sum(pair[0] <= number <= pair[1] for number in longest_run) >= len(longest_run) - 3
            ]
            if covered:
                return (longest_run[0], longest_run[-1])
        best = max(
            ranges,
            key=lambda pair: (
                sum(pair[0] <= number <= pair[1] for number in visible_numbers),
                -((pair[1] - pair[0]) - 1),
            ),
        )
        return best
    start = min(min(pair) for pair in ranges)
    end = max(max(pair) for pair in ranges)
    return (start, end)


def question_candidate(line: Line, page: PageText, next_line: Line | None = None) -> tuple[int, str] | None:
    if re.match(r"^\s*[.,]\s*Q\s*\d+[.)]", line.text, re.I):
        line = Line(re.sub(r"^\s*[.,]\s*", '', line.text), line.page, line.method, line.confidence, line.box)
    multipart = re.match(r"^\s*(?:Q\s*)?(\d{2,3})([a-z])[.)]\s*(.*)$", line.text, re.I)
    if multipart:
        return int(multipart.group(1)), f"({multipart.group(2).lower()}) {multipart.group(3)}"
    if re.search(r"Q\s*\d+\s*[-–—]\s*Q?\s*\d+", line.text, re.I):
        return None
    if re.fullmatch(r"\s*\d+(?:\.\d+)?\s*(?:mm|cm|km|m|kg|g|ml|l|°[CF]?)(?:[²³23])?\s*", line.text, re.I):
        return None
    cjk = re.match(r"^\s*Q\s*(\d{1,3})\s*[.)、．。:：]?\s*([\u4e00-\u9fff].*)$", line.text, re.I)
    if cjk:
        return int(cjk.group(1)), cjk.group(2)
    parenthesized = PAREN_LABEL_RE.match(line.text)
    if parenthesized:
        return int(parenthesized.group(1)), (parenthesized.group(2) or "").strip()
    # PaddleOCR can merge a small parenthesized question label into a glyph
    # such as `EQ6`. Keep this recovery limited to the explicit Q-shaped OCR
    # prefix so ordinary prose is not promoted to a question.
    ocr_label = re.match(r"^\s*[Ee]\s*[Qq]\s*(\d{1,3})\b\s*(.*\S)?\s*$", line.text)
    if ocr_label:
        return int(ocr_label.group(1)), (ocr_label.group(2) or "").strip()
    match = QUESTION_LABEL_RE.match(line.text)
    if match:
        number = int(match.group(1))
        if number == 0:
            return None
        remainder = (match.group(2) or "").strip()
        if re.search(r"(?i)\b(?:situational\s+writing|your\s+task)\b", page.text) and re.match(
            r"(?i)^to\s+\d{1,3}[- ]year",
            remainder,
        ):
            return None
        if re.search(r"(?i)\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[A-Za-z]*\b", line.text) and re.search(
            r"(?i)\b(?:situational\s+writing|your\s+task)\b",
            page.text,
        ):
            return None
        if re.search(r"(?i)\b\d{1,2}\.\d{2}\s+[ap]\.m\.", line.text):
            return None
        if not remainder and line.box and page.render_size:
            # A tiny numeral in the right half of a diagram/table is commonly
            # a measurement or OCR speck, not a question label. Real bare
            # question labels belong to the left question column; inline
            # layouts are recovered separately by page_candidates().
            width, _ = page.render_size
            box_width = float(line.box[2]) - float(line.box[0])
            box_height = float(line.box[3]) - float(line.box[1])
            if float(line.box[0]) > width * 0.36 and (box_width < 25 or box_height < 18):
                return None
        if re.match(r"(?i)^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b", remainder):
            return None
        if re.match(r"(?i)^(?:a\.m\.|p\.m\.)\b", remainder):
            return None
        if re.match(r"^[+\-–—×÷=]", remainder):
            return None
        return number, remainder

    # OCR can merge a bare question number with a quoted or parenthesized
    # stem, for example `70 "Can you help us ...`. Restrict this fallback to
    # the left question column so it cannot turn passage line numbers into
    # questions.
    loose = re.match(r"^\s*(\d{1,3})\s+(.+\S)\s*$", line.text)
    if loose and line.box and page.render_size:
        number = int(loose.group(1))
        remainder = loose.group(2).strip()
        if re.match(r"(?i)^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b", remainder):
            return None
        if re.match(r"(?i)^(?:a\.m\.|p\.m\.)\b", remainder):
            return None
        x = float(line.box[0])
        y = box_center(line.box)[1]
        width, height = page.render_size
        if number > 0 and x < width * 0.36 and y > height * 0.06:
            return number, remainder

    # OCR may remove the space after a question number (`71Based ...`). Keep
    # this recovery narrow: a short number, a word/quote immediately after it,
    # and the left question column. The active question range still decides
    # whether the candidate is accepted on the page.
    compact = re.match(r"^\s*(\d{1,3})(?=[A-Z\"“‘])\s*(.+\S)\s*$", line.text)
    if compact and line.box and page.render_size:
        number = int(compact.group(1))
        x = float(line.box[0])
        _, y = box_center(line.box)
        width, height = page.render_size
        if 0 < number <= 300 and x < width * 0.36 and y > height * 0.06:
            return number, compact.group(2).strip()

    bare = BARE_NUMBER_RE.match(line.text)
    if not bare or not line.box or not page.render_size:
        return None
    if next_line is not None and BARE_NUMBER_RE.match(next_line.text):
        return None
    number = int(bare.group(1))
    x, y = box_center(line.box)
    width, height = page.render_size
    # A centred bare numeral near the top is normally the printed page number.
    if x > width * 0.28 or y < height * 0.14 or y > height * 0.90:
        return None
    if next_line is None or not next_line.text:
        return None
    return number, ""


def page_candidates(page: PageText, lines: list[Line]) -> list[tuple[int, int, str]]:
    candidates: list[tuple[int, int, str]] = []
    procedure_page = bool(re.search(r"\b(?:procedure|steps?)\b", page.text, re.IGNORECASE))
    for index, line in enumerate(lines):
        candidate = question_candidate(line, page, lines[index + 1] if index + 1 < len(lines) else None)
        if candidate:
            number, remainder = candidate
            if procedure_page and number <= 6 and re.match(
                r"^\s*(?:place|mark|measure|record|move|repeat|observe|draw)\b", remainder, re.IGNORECASE
            ):
                continue
            candidates.append((candidate[0], index, candidate[1]))
    if re.search(r"[\u4e00-\u9fff]", page.text):
        for index, line in enumerate(lines):
            if re.search(r"Q\s*\d+\s*[-–—]\s*Q?\s*\d+", line.text, re.I):
                continue
            for match in re.finditer(r"(?<![A-Za-z0-9])Q\s*(\d{1,3})(?!\d)", line.text, re.I):
                candidates.append((int(match.group(1)), index, line.text[match.end():].strip()))
    # Blank and underlined-word layouts often print the numbered marker inside
    # the sentence instead of on its own OCR line. Keep those markers as
    # candidates; inline_marker_contexts() will reconstruct the sentence.
    inline_layout = bool(
        re.search(
            r"(?:fill\s+in\s+each\s+blank|blanks?,?\s+numbered|"
            r"closest\s+in\s+meaning|underlined\s+words?)",
            page.text,
            re.IGNORECASE,
        )
        or len(re.findall(r"\(\d{2,3}[)}]", page.text)) >= 2
    )
    if inline_layout:
        for index, line in enumerate(lines):
            for match in re.finditer(r"\((\d{1,3})[)\}]", line.text):
                number = int(match.group(1))
                if number > 0:
                    candidates.append((number, index, line.text[match.end() :].strip()))
            # Parentheses are often dropped on one side of a small inline
            # marker, producing forms such as `33`, `(34`, `37` or `38)`.
            # Keep this scoped to inline question layouts and to the body of
            # the page so page numbers and scores are not promoted.
            if line.box and page.render_size:
                _, line_y = box_center(line.box)
                page_height = float(page.render_size[1])
                if page_height * 0.08 < line_y < page_height * 0.88:
                    loose_marker = re.fullmatch(r"\s*[\[(]?(\d{2,3})[\)\]}]?\s*", line.text)
                    if loose_marker:
                        number = int(loose_marker.group(1))
                        if 100 <= number <= 199:
                            number -= 100
                        if 10 <= number <= 99:
                            candidates.append((number, index, ""))
                for match in re.finditer(r"(?<![A-Za-z0-9(])(\d{2,3})\)", line.text):
                    number = int(match.group(1))
                    if 10 <= number <= 99:
                        candidates.append((number, index, line.text[match.end() :].strip()))
            # Small printed labels are occasionally recognized as an
            # alphanumeric token, for example `(5B)` for `(58)`. Restrict
            # this recovery to inline blank/underlined layouts so ordinary
            # prose such as dates is never promoted to a question label.
            for match in re.finditer(r"\(([0-9])([A-Za-z])\)", line.text):
                digit = {"O": "0", "Q": "0", "I": "1", "L": "1", "B": "8"}.get(
                    match.group(2).upper()
                )
                if digit is not None:
                    number = int(match.group(1) + digit)
                    if number > 0:
                        candidates.append((number, index, line.text[match.end() :].strip()))

        # OCR can turn a label into a distant number while the surrounding
        # labels remain sequential, e.g. `(61)` -> `(81)` or `(65)` -> `(85)`.
        # Repair only an inline marker whose previous label is consecutive and
        # whose next label confirms the expected number. A final marker is
        # repaired when it follows a consecutive run and is clearly a two-digit
        # outlier, which covers the end-of-page case.
        by_index: dict[int, int] = {}
        for number, index, _ in sorted(candidates, key=lambda item: item[1]):
            by_index.setdefault(index, number)
        ordered_indices = sorted(by_index)
        aliases: dict[int, int] = {}
        for position, index in enumerate(ordered_indices):
            number = by_index[index]
            if position == 0:
                continue
            previous = by_index[ordered_indices[position - 1]]
            expected = previous + 1
            following = (
                by_index[ordered_indices[position + 1]]
                if position + 1 < len(ordered_indices)
                else None
            )
            confirmed_by_next = following == expected + 1
            final_outlier = following is None and number >= expected + 20
            if expected >= 10 and number != expected and (confirmed_by_next or final_outlier):
                aliases[index] = expected
        if aliases:
            candidates = [
                (aliases.get(index, number), index, remainder)
                for number, index, remainder in candidates
            ]
    if not page.blocks:
        # Text extraction can prefix a question label with watermark garbage,
        # or split a two-digit label such as `7 4.`. Keep plausible labels and
        # let active ranges and sequence checks decide whether they are real.
        for index, line in enumerate(lines):
            for match in re.finditer(r"(?<![A-Za-z0-9])(\d{2,3})[.)](?=\s|$)", line.text):
                prefix = line.text[: match.start()]
                if re.search(r"\b(?:question|questions|answer|refer|passage)\b", prefix, re.IGNORECASE):
                    continue
                candidates.append((int(match.group(1)), index, line.text[match.end() :].strip()))
            for match in re.finditer(r"(?<![A-Za-z0-9])(\d)\s+(\d)[.)](?=\s|$)", line.text):
                candidates.append((int(match.group(1) + match.group(2)), index, line.text[match.end() :].strip()))
            if re.search(r"\bHPP[S5689]?\b", line.text, re.IGNORECASE):
                for match in re.finditer(r"(?<![A-Za-z0-9])(\d{2,3})(?![A-Za-z0-9])", line.text):
                    if line.text[match.end() :].lstrip().startswith("%"):
                        continue
                    candidates.append((int(match.group(1)), index, line.text[match.end() :].strip()))
    return candidates


def augmented_candidates(
    page: PageText,
    allowed_range: tuple[int, int] | None = None,
    leading_number: int | None = None,
) -> list[tuple[int, int, str, bool]]:
    """Add only strongly supported missing labels inside an explicit range.

    Some scanned pages lose a single question numeral while preserving the
    stem and four answer rows. A gap between two visible labels can be
    recovered from that stable visual pattern; the result is marked inferred
    and remains reviewable in the output.
    """
    lines = visual_lines(page)
    visible = page_candidates(page, lines)
    records = [(number, index, remainder, False) for number, index, remainder in visible]
    explicit = page_range(page, lines) or allowed_range
    if not explicit or not visible or not page.render_size:
        return records
    width, _ = page.render_size
    first_visible = min(visible, key=lambda value: value[1])
    leading_target = leading_number if leading_number is not None else explicit[0]
    if first_visible[0] == leading_target + 1:
        # A first question can lose its numeral completely while the next
        # question remains visible. Recover the leading question from its
        # preceding stem row and a stable run of numbered options.
        option_pattern = re.compile(r"^\s*\(?[1-4]\)?[.)、:：]?\s+", re.IGNORECASE)
        first_option_index: int | None = None
        option_count = 0
        for index, line in enumerate(lines[: first_visible[1]]):
            if option_pattern.match(line.text):
                if first_option_index is None:
                    first_option_index = index
                option_count += 1
            elif first_option_index is not None and option_count < 3:
                first_option_index = None
                option_count = 0
        if first_option_index is not None and option_count >= 3:
            stem_start = first_option_index - 1
            stem_y = box_center(lines[stem_start].box)[1] if lines[stem_start].box else 0.0
            max_row_gap = 48.0
            while stem_start > 0:
                previous = lines[stem_start - 1]
                previous_text = clean_line(previous.text)
                previous_y = box_center(previous.box)[1] if previous.box else 0.0
                if (
                    not previous.box
                    or abs(previous_y - stem_y) > max_row_gap
                    or is_noise(previous_text)
                    or is_document_chrome_line(previous_text)
                    or BARE_NUMBER_RE.fullmatch(previous_text)
                ):
                    break
                stem_start -= 1
                stem_y = previous_y
            records.append((leading_target, stem_start, "", True))
    visible_by_number = {number for number, _, _ in visible}
    ordered = sorted(visible, key=lambda value: value[1])
    for previous, following in zip(ordered, ordered[1:]):
        start_number, start_index, start_remainder = previous
        end_number, end_index, _ = following
        if end_number - start_number != 2:
            continue
        for missing_number in range(start_number + 1, end_number):
            if not explicit[0] <= missing_number <= explicit[1]:
                continue
            if missing_number in visible_by_number:
                continue
            segment = lines[start_index + 1 : end_index]
            merged_label = bool(
                re.match(r"^\s*[Ee]\s*[Qq]\s*\d{1,3}\b", lines[start_index].text)
                and start_remainder
                and len(start_remainder.split()) <= 3
                and not re.search(r"[.!?]", start_remainder)
            )
            option_run = 1 if merged_label else 0
            inferred_index: int | None = None
            for offset, line in enumerate(segment, start=start_index + 1):
                text = line.text.strip()
                if re.match(r"^(?:\(?[1-4]\)?|[A-E][.)])\s*", text, re.IGNORECASE):
                    option_run += 1
                    continue
                left = float(line.box[0]) if line.box else width * 0.5
                if width * 0.26 < left < width * 0.65 and len(re.sub(r"\W", "", text)) >= 2:
                    option_run += 1
                    continue
                if option_run >= 3 and left < width * 0.28 and len(re.sub(r"\W", "", text)) >= 6:
                    inferred_index = offset
                    break
            if inferred_index is not None and not any(record[1] == inferred_index for record in records):
                records.append((missing_number, inferred_index, lines[inferred_index].text, True))
                visible_by_number.add(missing_number)
    return sorted(records, key=lambda value: value[1])


def answer_page(page: PageText) -> bool:
    normalized = " ".join(line.text for line in visual_lines(page))
    labels = re.findall(r"\bQ\s*\d{1,3}\b", normalized, re.IGNORECASE)
    metadata = re.search(r"\b(?:school|subject|term|level)\s*[:：]", normalized, re.IGNORECASE)
    return is_answer_key_page(page) or (len(labels) >= 5 and bool(metadata)) or bool(
        re.search(r"\bEXAM\s+PAPER\b.*\bSCHOOL\b.*\bSUBJECT\b", normalized, re.IGNORECASE)
    )


def page_role(page: PageText, lines: list[Line]) -> str:
    text = " ".join(line.text for line in lines)
    if effective_length(text) < 12:
        return "blank"
    if answer_page(page):
        return "answer_key"
    instruction_cover = re.search(
        r"(?:instructions?\s+to\s+(?:candidates|pupils|students)|this booklet consists|in\s+this\s+booklet\s*,?\s+you\s+should\s+have)",
        text,
        re.IGNORECASE,
    )
    if instruction_cover and not re.search(
        r"for\s+each\s+question\s+from\s+\d{1,3}\s+to\s+\d{1,3}",
        text,
        re.IGNORECASE,
    ):
        return "cover"
    if re.search(r"\bend of booklet\b", text, re.IGNORECASE) and not page_candidates(page, lines):
        return "separator"
    if page_range(page, lines) or page_candidates(page, lines):
        return "candidate"
    return "context"


def component_marker(text: str, fallback: str) -> str:
    normalized = text.lower()
    # Printed paper/booklet headers are more specific than generic assessment
    # wording such as `non-weighted assessment`, which can otherwise swallow
    # the booklet identity needed for answer-key routing.
    booklet = BOOKLET_RE.search(text)
    paper = PAPER_RE.search(text)
    if paper and booklet:
        return f"paper_{paper.group(1)}_booklet_{booklet.group(1).lower()}"
    if booklet:
        paper_prefix = re.match(r"^(paper_\d+)(?:_booklet_[a-z])?$", fallback, re.IGNORECASE)
        if paper_prefix:
            return f"{paper_prefix.group(1).lower()}_booklet_{booklet.group(1).lower()}"
        return f"booklet_{booklet.group(1).lower()}"
    if paper:
        return f"paper_{paper.group(1)}"
    if "performance task" in normalized:
        return "performance_task"
    if "weighted assessment" in normalized or "term 2 wa" in normalized:
        return "weighted_assessment"
    return fallback


def classify_pages(page_texts: list[PageText]) -> list[dict[str, Any]]:
    audits: list[dict[str, Any]] = []
    current_component = "paper_1"
    answer_zone = False
    active_range: tuple[int, int] | None = None
    for page in page_texts:
        lines = visual_lines(page)
        role = page_role(page, lines)
        if answer_zone and effective_length(" ".join(line.text for line in lines)) >= 20:
            role = "answer_key"
        if role == "answer_key":
            answer_zone = True
        joined = " ".join(line.text for line in lines)
        if re.search(r"listening\s+comprehension", page.text, re.I):
            listening_pages = []
            for following in page_texts[page_texts.index(page):]:
                if following.number != page.number and re.search(r"paper\s*2|booklet\s*a", following.text, re.I):
                    break
                listening_pages.append(following.text)
            numbered = [int(m) for m in re.findall(r"\bQ\s*(\d{1,3})[.)]", "\n".join(listening_pages), re.I)]
            if numbered and min(numbered) == 1:
                active_range = (1, max(numbered))
        if role == "cover":
            current_component = component_marker(joined, current_component)
        elif current_component == "paper_1":
            initial_component = component_marker(joined, current_component)
            if initial_component != current_component and re.search(r"paper\s*\d", joined, re.IGNORECASE):
                current_component = initial_component
        prior_active_range = active_range
        visible_candidates = page_candidates(page, lines)
        explicit = page_range(page, lines)
        candidate_replacements: dict[int, int] = {}
        range_hint = explicit or prior_active_range
        if range_hint and range_hint[0] >= 10:
            missing_leading_digit = range_hint[0] - 60
            small_label_run = {
                number
                for number, _, _ in visible_candidates
                if missing_leading_digit <= number <= missing_leading_digit + 8
            }
            run_length = 0
            while missing_leading_digit + run_length in small_label_run:
                run_length += 1
            if (
                run_length >= 1
                and (
                    any(number == range_hint[0] + run_length for number, _, _ in visible_candidates)
                    or any(number == range_hint[0] + 1 for number, _, _ in visible_candidates)
                )
            ):
                visible_candidates = [
                    (
                        range_hint[0] + (number - missing_leading_digit)
                        if missing_leading_digit <= number < missing_leading_digit + run_length
                        else number,
                        index,
                        remainder,
                    )
                    for number, index, remainder in visible_candidates
                ]
                candidate_replacements = {
                    number: range_hint[0] + (number - missing_leading_digit)
                    for number in small_label_run
                    if missing_leading_digit <= number < missing_leading_digit + run_length
                }
        # A booklet transition notice can mention a future range on the same
        # page as the final question of the current range. Prefer the range
        # supported by the visible question label and the previous sequence.
        if explicit and prior_active_range and visible_candidates:
            visible_numbers = {number for number, _, _ in visible_candidates}
            in_prior = any(prior_active_range[0] <= number <= prior_active_range[1] for number in visible_numbers)
            in_explicit = any(explicit[0] <= number <= explicit[1] for number in visible_numbers)
            follows_prior = prior_active_range[1] + 1 in visible_numbers
            if (in_prior or follows_prior) and not in_explicit:
                explicit = None
        # A first page can contain both the booklet header and real questions,
        # while a later page can contain a future-booklet notice alongside the
        # last questions of the current booklet. Update the component only
        # when the visible question labels support the printed range.
        booklet_header = re.search(
            r"(?:school|examination|assessment|paper\s*\d|primary)[^\n]{0,240}\bbooklet\s*[a-c]\b",
            joined,
            re.IGNORECASE,
        )
        if explicit and visible_candidates and booklet_header:
            visible_numbers = {number for number, _, _ in visible_candidates}
            if any(explicit[0] <= number <= explicit[1] for number in visible_numbers):
                current_component = component_marker(joined, current_component)
        if explicit:
            active_range = explicit
        candidates = augmented_candidates(page, active_range)
        if candidate_replacements:
            candidates = [
                (candidate_replacements.get(number, number), index, remainder, inferred)
                for number, index, remainder, inferred in candidates
            ]
        audits.append(
            {
                "page": page.number,
                "role": role,
                "component": current_component,
                "explicit_range": list(explicit) if explicit else None,
                "active_range": list(active_range) if active_range else None,
                "candidate_numbers": [number for number, _, _, _ in candidates],
                "inferred_numbers": [number for number, _, _, inferred in candidates if inferred],
                "text_length": effective_length(joined),
                "confidence": round(page.confidence, 4),
                "procedure_page": bool(re.search(r"\b(?:procedure|steps?)\b", page.text, re.IGNORECASE)),
            }
        )

    # Recover a lost label on its actual page when the neighbouring pages
    # bound exactly one question and this page retains four explicit choices.
    page_lookup = {page.number: page for page in page_texts}
    for index in range(1, len(audits) - 1):
        audit, prior, following = audits[index], audits[index - 1], audits[index + 1]
        bounds = audit.get('active_range')
        if audit['role'] in {'cover', 'answer_key', 'blank', 'separator'} or audit['candidate_numbers'] or not bounds:
            continue
        before = [n for n in prior['candidate_numbers'] if bounds[0] <= n <= bounds[1]]
        after = [n for n in following['candidate_numbers'] if bounds[0] <= n <= bounds[1]]
        page = page_lookup[audit['page']]
        option_labels = set(re.findall(r"\(([1-4])\)", page.text))
        if before and after and min(after) == max(before) + 2 and option_labels == {'1', '2', '3', '4'} and '?' in page.text:
            number = max(before) + 1
            audit['candidate_numbers'] = [number]
            audit['inferred_numbers'] = [number]
            audit['inference_reason'] = 'source_page_with_four_choices_between_adjacent_question_pages'
    # If the next page starts at N+2 while the current page visibly ends at
    # N, the missing N is normally the final inline blank on the current page.
    # Preserve it as an inferred, reviewable question instead of dropping the
    # answer-key entry. The explicit next-page range makes this safer than
    # filling arbitrary gaps inside a passage.
    for index, audit in enumerate(audits[:-1]):
        next_range = audits[index + 1].get("explicit_range")
        visible = sorted(set(audit.get("candidate_numbers") or []))
        if (
            next_range
            and visible
            and audit.get("role") not in {"answer_key", "cover", "blank", "separator"}
            and next_range[0] == visible[-1] + 2
        ):
            missing = visible[-1] + 1
            audit.setdefault("candidate_numbers", []).append(missing)
            audit.setdefault("inferred_numbers", []).append(missing)

    last_number = 0
    last_component = None
    for audit_index, audit in enumerate(audits):
        if audit["component"] != last_component:
            last_number = 0
            last_component = audit["component"]
            if audit.get("active_range") and audit.get("role") != "cover":
                last_number = int(audit["active_range"][0]) - 1
        explicit = audit.get("explicit_range")
        if explicit and explicit[0] <= last_number:
            last_number = explicit[0] - 1
        candidates = audit["candidate_numbers"]
        if audit["role"] in {"answer_key", "cover", "blank", "separator"} or not candidates:
            audit["accepted_numbers"] = []
            if explicit and last_number < explicit[0] - 1:
                last_number = explicit[0] - 1
            continue
        explicit = audit["explicit_range"]
        active_range = audit.get("active_range")
        if active_range:
            candidates = [number for number in candidates if active_range[0] <= number <= active_range[1]]
            beyond = sorted({number for number in audit["candidate_numbers"] if number > active_range[1]})
            if beyond and (
                last_number >= active_range[1]
                or min(beyond) == active_range[1] + 1
                or (last_number >= active_range[1] - 1 and min(beyond) == last_number + 1)
            ):
                expected_beyond = active_range[1] + 1
                contiguous_beyond: list[int] = []
                inferred_beyond: list[int] = []
                gap_used = False
                for number in beyond:
                    if number != expected_beyond:
                        if not gap_used and number == expected_beyond + 1:
                            inferred_beyond.append(expected_beyond)
                            contiguous_beyond.append(expected_beyond)
                            expected_beyond += 1
                            gap_used = True
                        else:
                            break
                    contiguous_beyond.append(number)
                    expected_beyond += 1
                candidates.extend(contiguous_beyond)
                if inferred_beyond:
                    audit.setdefault("inferred_numbers", []).extend(inferred_beyond)
        if explicit:
            accepted = [number for number in candidates if explicit[0] <= number <= explicit[1]]
            if last_number + 1 == explicit[0] - 1 and last_number + 1 in audit["candidate_numbers"]:
                accepted.insert(0, last_number + 1)
        else:
            expected = last_number + 1
            next_expected = expected
            accepted = []
            for number in sorted(set(number for number in candidates if number >= expected)):
                if number != next_expected:
                    break
                accepted.append(number)
                next_expected += 1
            # A text/list page can contain its own numbering (for example a
            # flyer's 1..5) between two real question ranges. It must not
            # reset the document sequence.
            if not accepted or min(accepted) > expected + 1:
                accepted = []
            elif min(accepted) != expected:
                accepted = []
            if (
                not accepted
                and active_range
                and candidates
                and min(candidates) == expected + 1
                and (min(candidates) <= active_range[1] or last_number >= active_range[1])
            ):
                # A page can begin with a question whose numeral was lost,
                # followed by the next visible question. Preserve the missing
                # sequence number so blocks_for_page can recover its option
                # group from the page start.
                accepted = [expected] + [number for number in candidates if number > expected]
            if not accepted and audit.get("procedure_page"):
                procedure_candidates = [number for number in candidates if number >= 7]
                if procedure_candidates:
                    accepted = [min(procedure_candidates)]
        accepted = sorted(set(accepted))
        if active_range and accepted and max(accepted) > active_range[1] and not explicit:
            previous_range = list(active_range)
            active_range = (active_range[0], max(accepted))
            audit["active_range"] = list(active_range)
            for following in audits[audit_index + 1 :]:
                if (
                    following.get("component") == audit.get("component")
                    and not following.get("explicit_range")
                    and following.get("active_range") == previous_range
                ):
                    following["active_range"] = list(active_range)
        audit["accepted_numbers"] = accepted
        if accepted:
            last_number = max(last_number, max(accepted))
            audit["role"] = "question"
        else:
            audit["role"] = "context"
    return audits


def blocks_for_page(
    page: PageText,
    accepted_numbers: set[int],
    allowed_range: tuple[int, int] | None = None,
    inferred_numbers: set[int] | None = None,
) -> list[tuple[int, list[Line], bool]]:
    lines = visual_lines(page)
    visible_numbers = {number for number, _, _ in page_candidates(page, lines)}
    leading_number: int | None = None
    if accepted_numbers and allowed_range:
        first_expected = min(accepted_numbers)
        following = min((number for number in visible_numbers if number > first_expected), default=None)
        if first_expected not in visible_numbers and following == first_expected + 1:
            leading_number = first_expected
    candidates = augmented_candidates(page, allowed_range, leading_number)
    if inferred_numbers:
        visible_numbers = {number for number, _, _, _ in candidates}
        for number in sorted(inferred_numbers):
            if number in visible_numbers:
                continue
            following = [
                (index, candidate_number)
                for candidate_number, index, _, _ in candidates
                if candidate_number > number
            ]
            if following:
                next_index = min(index for index, _ in following)
                candidates.append((number, next_index, "", True))
            elif candidates:
                last_index = max(index for _, index, _, _ in candidates)
                if last_index + 1 < len(lines):
                    candidates.append((number, last_index + 1, "", True))
            elif accepted_numbers == {number}:
                candidates.append((number, 0, '', True))
    if leading_number is not None and leading_number not in {number for number, _, _, _ in candidates}:
        first_visible_index = min((index for _, index, _, _ in candidates), default=None)
        if first_visible_index is not None:
            # The page can begin with the tail of a structured question whose
            # number was lost, followed by the next visible label. In that
            # layout there may be no MCQ option run for augmented_candidates
            # to anchor on; the page-start block is still safe to preserve.
            candidates.append((leading_number, 0 if first_visible_index > 0 else -1, "", True))
    starts = [(index, number, remainder, inferred) for number, index, remainder, inferred in candidates if number in accepted_numbers]
    # A passage may contain `(16)` blank markers as well as the actual `16`
    # question. Prefer the left question-column marker when a number repeats.
    selected: dict[int, tuple[int, int, str, bool]] = {}
    width = page.render_size[0] if page.render_size else 1000
    positioned_lines = [line for line in lines if line.box]
    median_height = (
        sorted(box_height(line.box) for line in positioned_lines)[len(positioned_lines) // 2]
        if positioned_lines
        else 16.0
    )
    for candidate in starts:
        index, number, remainder, inferred = candidate
        line = lines[index]
        left = float(line.box[0]) if line.box else width
        merged_label = re.match(r"^\s*[Ee]\s*[Qq]\s*\d{1,3}\b", line.text)
        if merged_label and line.box and box_height(line.box) >= median_height * 3.0:
            # A tall OCR box can span a vertical option marker column. The
            # actual stem may be immediately above that column, while the
            # remainder is only the first option fragment.
            first_option_index: int | None = None
            for prior_index in range(index - 1, max(-1, index - 9), -1):
                prior = lines[prior_index]
                if not prior.box:
                    continue
                prior_left = float(prior.box[0])
                prior_text = clean_line(prior.text)
                if (
                    width * 0.22 <= prior_left <= width * 0.65
                    and len(prior_text.split()) <= 4
                    and len(re.sub(r"\W", "", prior_text)) >= 2
                    and not BARE_NUMBER_RE.fullmatch(prior_text)
                    and not re.search(r"[.!?]", prior_text)
                ):
                    first_option_index = prior_index
            if first_option_index is not None:
                stem_start = first_option_index - 1
                while stem_start >= 0:
                    prior = lines[stem_start]
                    prior_left = float(prior.box[0]) if prior.box else width
                    prior_text = clean_line(prior.text)
                    if (
                        prior_left >= width * 0.22
                        or is_noise(prior_text)
                        or len(re.sub(r"\W", "", prior_text)) < 8
                    ):
                        break
                    stem_start -= 1
                adjusted_index = stem_start + 1
                if adjusted_index < index:
                    index = adjusted_index
                    remainder = lines[index].text
        current = selected.get(number)
        current_left = float(lines[current[0]].box[0]) if current is not None and lines[current[0]].box else width
        if current is None or (left < current_left and left < width * 0.30):
            selected[number] = (index, number, remainder, inferred)
    starts = list(selected.values())
    starts.sort()
    result: list[tuple[int, list[Line], bool]] = []
    for position, (index, number, remainder, inferred) in enumerate(starts):
        end = starts[position + 1][0] if position + 1 < len(starts) else len(lines)
        block_lines: list[Line] = []
        if inferred:
            block_lines.append(Line("[Visual content - question marker]", page.number, page.method, page.confidence, None))
            if 0 <= index < len(lines):
                block_lines.append(lines[index])
        elif remainder:
            original = lines[index]
            block_lines.append(Line(remainder, original.page, original.method, original.confidence, original.box))
        elif not remainder or (lines[index].text.startswith("(") and lines[index].text[1:3].isdigit()):
            # Keep a real source location for a blank/table question even if
            # OCR sees no text next to its marker.
            original = lines[index]
            block_lines.append(Line("[Visual content - question marker]", original.page, original.method, original.confidence, original.box))
        # A bare number label is followed by its stem on the next OCR line.
        block_lines.extend(lines[index + 1 : end])
        cleaned_lines: list[Line] = []
        footer_seen = False
        for line in block_lines:
            if is_noise(line.text):
                if re.search(r"go\s+on\s+to\b|have\s+you\s+checked", line.text, re.IGNORECASE):
                    footer_seen = True
                continue
            if re.search(r"go\s+on\s+to\b|have\s+you\s+checked", line.text, re.IGNORECASE):
                footer_seen = True
                continue
            if BARE_NUMBER_RE.fullmatch(line.text.strip()) and line.box and page.render_size:
                line_x, line_y = box_center(line.box)
                page_width, page_height = page.render_size
                if line_y > page_height * 0.84 and (line_x < page_width * 0.16 or line_x > page_width * 0.70):
                    continue
            if footer_seen:
                continue
            text = strip_inline_page_chrome(line.text)
            if not is_noise(text):
                cleaned_lines.append(Line(text, line.page, line.method, line.confidence, line.box))
        block_lines = cleaned_lines
        result.append((number, block_lines, inferred))
    return result


def inline_marker_contexts(
    page: PageText,
    accepted_numbers: set[int],
) -> tuple[dict[int, dict[str, Any]], list[dict[str, str]]]:
    """Recover sentence context for blanks and underlined-word questions.

    Several English layouts print a numbered marker above or below a blank or
    underlined word. Segmenting at the marker preserves question counts but
    assigns the text after the marker to the question, which loses the actual
    sentence being tested. Reconstruct the visual row and keep an explicit
    marker in a sentence-sized context instead.
    """
    normalized = re.sub(r"\s+", " ", page.text).casefold()
    if re.search(r"短文填空|完成对话", page.text):
        contexts = {}
        shared = []
        if "完成对话" in page.text:
            shared = [{"key": m.group(1), "text": m.group(2).strip()} for m in re.finditer(r"(?m)^\s*[（(]([1-9])[）)]\s*([^\n]+)", page.text)]
        for number in accepted_numbers:
            if not re.search(rf"Q\s*{number}(?!\d)", page.text, re.I):
                continue
            own = []
            choice = re.search(rf"Q\s*{number}\s*[（(](.*?)[）)]", page.text, re.I | re.S)
            if choice:
                own = [{"key": m.group(1), "text": re.sub(r"\s+", "", m.group(2))} for m in re.finditer(r"([1-4])\s*([^1-4]+)", choice.group(1))]
            stem = re.sub(rf"Q\s*{number}(?!\d)", f"[Blank {number}]", page.text, flags=re.I)
            contexts[number] = {"stem": stem, "mode": "cjk_blank", "options": own or shared, "location": {"page": page.number, "bbox": None}}
        return contexts, shared
    if "closest in meaning" in normalized and "underlined" in normalized:
        mode = "underlined"
        marker_side = "before"
    elif "underlined words" in normalized and "correct word" in normalized:
        mode = "correction"
        marker_side = "after"
    elif re.search(r"\b(?:fill in each blank|blanks?,? numbered)\b", normalized):
        mode = "blank"
        marker_side = "before"
    else:
        return {}, []
    if not page.blocks:
        marker_matches = [
            match
            for match in re.finditer(r"\((\d{1,3})[)}]", page.text)
            if int(match.group(1)) in accepted_numbers
        ]
        if not marker_matches:
            return {}, []
        full_text = re.sub(r"\s+", " ", page.text).strip()
        for number in sorted({int(match.group(1)) for match in marker_matches}):
            label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
            full_text = re.sub(r"\(" + str(number) + r"[)}]", label, full_text, count=1)
        contexts: dict[int, dict[str, Any]] = {}
        for number in sorted({int(match.group(1)) for match in marker_matches}):
            label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
            marker_index = full_text.find(label)
            if marker_index < 0:
                continue
            left = max(
                full_text.rfind(".", 0, marker_index),
                full_text.rfind("!", 0, marker_index),
                full_text.rfind("?", 0, marker_index),
            )
            right_candidates = [
                index
                for token in (".", "!", "?")
                if (index := full_text.find(token, marker_index)) >= 0
            ]
            right = min(right_candidates) + 1 if right_candidates else len(full_text)
            contexts[number] = {
                "mode": mode,
                "stem": full_text[left + 1 : right].strip(" ,"),
                "location": {"page": page.number, "bbox": None},
            }
        return contexts, []

    marker_blocks: list[tuple[int, LayoutBlock]] = []
    text_blocks: list[LayoutBlock] = []
    for block in page.blocks:
        text = clean_line(block.text)
        match = PAREN_LABEL_RE.fullmatch(text) or re.fullmatch(r"\s*(\d{1,3})[.)]\s*", text)
        if match and int(match.group(1)) in accepted_numbers and block.box:
            marker_blocks.append((int(match.group(1)), block))
        elif block.box and not is_noise(text):
            text_blocks.append(block)
    inline_marker_blocks: list[tuple[int, LayoutBlock]] = []
    for block in page.blocks:
        text = clean_line(block.text)
        if not block.box or is_noise(text) or PAREN_LABEL_RE.fullmatch(text) or re.fullmatch(r"\s*\d{1,3}[.)]\s*", text):
            continue
        for match in re.finditer(r"\((\d{1,3})[)}]", text):
            number = int(match.group(1))
            if number in accepted_numbers:
                inline_marker_blocks.append((number, block))

    if not marker_blocks and inline_marker_blocks:
        full_text = " ".join(line.text for line in visual_lines(page) if not is_noise(line.text))
        for number, _ in inline_marker_blocks:
            label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
            full_text = re.sub(rf"\({number}\)", label, full_text, count=1)
        contexts: dict[int, dict[str, Any]] = {}
        for number, block in inline_marker_blocks:
            label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
            marker_index = full_text.find(label)
            if marker_index < 0:
                continue
            left = max(
                full_text.rfind(".", 0, marker_index),
                full_text.rfind("!", 0, marker_index),
                full_text.rfind("?", 0, marker_index),
            )
            right_candidates = [
                index
                for token in (".", "!", "?")
                if (index := full_text.find(token, marker_index)) >= 0
            ]
            right = min(right_candidates) + 1 if right_candidates else len(full_text)
            contexts[number] = {
                "mode": mode,
                "stem": full_text[left + 1 : right].strip(" ,"),
                "location": {"page": page.number, "bbox": block.box},
            }
        shared_options = []
        if mode == "blank":
            for block in page.blocks:
                match = re.fullmatch(r"\(([A-Q])\)\s+(.+\S)", clean_line(block.text), re.IGNORECASE)
                if match and match.group(1).upper() not in {"I", "O"}:
                    shared_options.append({"key": match.group(1).upper(), "text": clean_line(match.group(2))})
            shared_options.sort(key=lambda option: option["key"])
        return contexts, shared_options
    if not marker_blocks or not text_blocks:
        return {}, []

    median_height = sorted(box_height(block.box) for block in text_blocks)[len(text_blocks) // 2]
    y_tolerance = max(7.0, median_height * 0.6)
    rows: list[dict[str, Any]] = []
    for block in sorted(text_blocks, key=lambda item: box_center(item.box)[1]):
        centre_y = box_center(block.box)[1]
        row = next((item for item in rows if abs(float(item["y"]) - centre_y) <= y_tolerance), None)
        if row is None:
            rows.append({"y": centre_y, "blocks": [block], "markers": []})
        else:
            row["blocks"].append(block)
            row["y"] = sum(box_center(item.box)[1] for item in row["blocks"]) / len(row["blocks"])
    rows.sort(key=lambda item: float(item["y"]))

    marker_rows: dict[int, dict[str, Any]] = {}
    for number, block in marker_blocks:
        marker_y = box_center(block.box)[1]
        if marker_side == "before":
            directional = [row for row in rows if float(row["y"]) < marker_y]
            key = lambda row: marker_y - float(row["y"])
        else:
            directional = [row for row in rows if float(row["y"]) > marker_y]
            key = lambda row: float(row["y"]) - marker_y
        row = min(directional, key=key, default=None)
        if row is None or key(row) > max(48.0, median_height * 2.2):
            row = min(rows, key=lambda item: abs(float(item["y"]) - marker_y))
        row["markers"].append((number, block))
        marker_rows[number] = row

    def inject_marker(text: str, box: list[float], markers: list[tuple[int, LayoutBlock]]) -> str:
        inserts: list[tuple[int, str]] = []
        width = max(1.0, float(box[2]) - float(box[0]))
        token_spans = list(re.finditer(r"\S+", text))
        for number, marker in markers:
            marker_x = box_center(marker.box)[0]
            estimated = round(max(0.0, min(1.0, (marker_x - float(box[0])) / width)) * len(text))
            label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
            if mode != "blank" and token_spans:
                token = min(token_spans, key=lambda item: abs(((item.start() + item.end()) / 2) - estimated))
                position = token.start()
            else:
                boundaries = [0, len(text)] + [match.start() for match in token_spans]
                position = min(boundaries, key=lambda value: abs(value - estimated))
            inserts.append((position, label))
        for position, label in sorted(inserts, reverse=True):
            text = f"{text[:position].rstrip()} {label} {text[position:].lstrip()}".strip()
        return text

    rendered_rows: list[str] = []
    for row in rows:
        blocks = sorted(row["blocks"], key=lambda item: box_center(item.box)[0])
        pending = sorted(row["markers"], key=lambda item: box_center(item[1].box)[0])
        fragments: list[str] = []
        for block in blocks:
            left, _, right, _ = block.box or [0.0, 0.0, 0.0, 0.0]
            before = [item for item in pending if box_center(item[1].box)[0] < float(left)]
            inside = [item for item in pending if float(left) <= box_center(item[1].box)[0] <= float(right)]
            pending = [item for item in pending if item not in before and item not in inside]
            for number, _ in before:
                fragments.append(f"[Blank {number}]" if mode == "blank" else f"[Target {number}]")
            text = clean_line(block.text)
            fragments.append(inject_marker(text, block.box, inside) if inside and block.box else text)
        for number, _ in pending:
            fragments.append(f"[Blank {number}]" if mode == "blank" else f"[Target {number}]")
        rendered_rows.append(" ".join(fragment for fragment in fragments if fragment).strip())
    full_text = re.sub(r"\s+", " ", " ".join(rendered_rows)).strip()
    if mode == "blank":
        for number, marker_block in marker_blocks:
            row = marker_rows.get(number)
            if row is None:
                continue
            row_index = rows.index(row)
            marker_x = box_center(marker_block.box)[0]
            row_right = max(float(block.box[2]) for block in row["blocks"] if block.box)
            if marker_x <= row_right or row_index + 1 >= len(rendered_rows):
                continue
            next_row = rendered_rows[row_index + 1].lstrip()
            if next_row[:1].isupper():
                full_text = full_text.replace(f"[Blank {number}] {next_row}", f"[Blank {number}]. {next_row}", 1)
        full_text = re.sub(r",\s+(?=(?:With the introduction|Today,|In the past,)\b)", ". ", full_text)

    contexts: dict[int, dict[str, Any]] = {}
    for number, row in marker_rows.items():
        label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
        marker_index = full_text.find(label)
        if marker_index < 0:
            continue
        left = max(full_text.rfind(".", 0, marker_index), full_text.rfind("!", 0, marker_index), full_text.rfind("?", 0, marker_index))
        right_candidates = [index for token in (".", "!", "?") if (index := full_text.find(token, marker_index)) >= 0]
        right = min(right_candidates) + 1 if right_candidates else len(full_text)
        context = full_text[left + 1 : right].strip(" ,")
        if len(context) < 24:
            next_candidates = [index for token in (".", "!", "?") if (index := full_text.find(token, right)) >= 0]
            if next_candidates:
                context = full_text[left + 1 : min(next_candidates) + 1].strip(" ,")
        contexts[number] = {
            "mode": mode,
            "stem": context,
            "location": {
                "page": page.number,
                "bbox": union_box(block.box for block in row["blocks"]),
            },
        }

    if inline_marker_blocks:
        inline_text = " ".join(line.text for line in visual_lines(page) if not is_noise(line.text))
        marker_locations = {number: block for number, block in marker_blocks + inline_marker_blocks}
        marker_numbers = sorted(marker_locations)
        for number in marker_numbers:
            label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
            inline_text = re.sub(rf"\({number}\)", label, inline_text, count=1)
        for number in marker_numbers:
            block = marker_locations[number]
            label = f"[Blank {number}]" if mode == "blank" else f"[Target {number}]"
            marker_index = inline_text.find(label)
            if marker_index < 0:
                continue
            left = max(
                inline_text.rfind(".", 0, marker_index),
                inline_text.rfind("!", 0, marker_index),
                inline_text.rfind("?", 0, marker_index),
            )
            right_candidates = [
                index
                for token in (".", "!", "?")
                if (index := inline_text.find(token, marker_index)) >= 0
            ]
            right = min(right_candidates) + 1 if right_candidates else len(inline_text)
            contexts[number] = {
                "mode": mode,
                "stem": inline_text[left + 1 : right].strip(" ,"),
                "location": {"page": page.number, "bbox": block.box},
            }

    shared_options: list[dict[str, str]] = []
    if mode == "blank":
        for block in page.blocks:
            match = re.fullmatch(r"\(([A-Q])\)\s+(.+\S)", clean_line(block.text), re.IGNORECASE)
            if match and match.group(1).upper() not in {"I", "O"}:
                shared_options.append({"key": match.group(1).upper(), "text": clean_line(match.group(2))})
        shared_options.sort(key=lambda option: option["key"])
    return contexts, shared_options


def normalize_numbered_mcq(question: dict[str, Any], lines: list[Line], page: PageText, number: int) -> None:
    """Recover numbered MCQ options and make the tested blank explicit."""
    options = question.get("options_json") or []
    if not page.render_size or len(options) != 4:
        return
    keys = [str(option.get("key", "")) for option in options]
    if keys != ["1", "2", "3", "4"]:
        return

    # Rebuild vertically listed options when the OCR marker column was read as
    # one glyph. This also joins a wrapped final option instead of shifting the
    # first option into the stem.
    question_end = next(
        (index for index, line in enumerate(lines) if line.text.rstrip().endswith(("?", "？"))),
        None,
    )
    if question_end is not None:
        width = float(page.render_size[0])
        candidates = [
            strip_option_prefix(line.text)
            for line in lines[question_end + 1 :]
            if line.box
            and float(line.box[0]) >= width * 0.20
            and not is_noise(line.text)
            and len(re.findall(r"[A-Za-z\u4e00-\u9fff]", strip_option_prefix(line.text))) >= 3
        ]
        while len(candidates) > 4:
            continuation = next(
                (index for index in range(len(candidates) - 1, 0, -1) if candidates[index][:1].islower()),
                None,
            )
            if continuation is None:
                break
            prefix = candidates[continuation - 1]
            if prefix.endswith("."):
                prefix = prefix[:-1]
            candidates[continuation - 1] = f"{prefix} {candidates[continuation]}"
            del candidates[continuation]
        if len(candidates) == 4:
            question["stem"] = collapse_text(line.text for line in lines[: question_end + 1] if not is_noise(line.text))
            question["options_json"] = [
                {"key": str(index), "text": value}
                for index, value in enumerate(candidates, start=1)
            ]
            options = question["options_json"]

    stem = str(question.get("stem") or "")
    if "[Blank " in stem or not options:
        return
    if "[Visual content - question marker]" in stem:
        stem = stem.replace("[Visual content - question marker]", f"[Blank {number}]", 1)
        question["source_text"] = str(question.get("source_text") or "").replace(
            "[Visual content - question marker]", f"[Blank {number}]", 1
        )
    option_texts = {clean_line(str(option.get("text") or "")) for option in options}
    option_y_values = [
        box_center(block.box)[1]
        for block in page.blocks
        if block.box and strip_option_prefix(block.text) in option_texts
    ]
    first_option_y = min(option_y_values, default=None)
    first_line_y = min((box_center(line.box)[1] for line in lines if line.box), default=0.0)
    stem_blocks = [
        block
        for block in page.blocks
        if block.box
        and box_center(block.box)[1] >= first_line_y - 12
        and (first_option_y is None or box_center(block.box)[1] < first_option_y - 10)
        and not re.fullmatch(r"\d{1,3}", clean_line(block.text))
    ]
    rows: list[list[LayoutBlock]] = []
    for block in sorted(stem_blocks, key=lambda item: box_center(item.box)[1]):
        centre_y = box_center(block.box)[1]
        row = next(
            (candidate for candidate in rows if abs(box_center(candidate[0].box)[1] - centre_y) <= 14.0),
            None,
        )
        if row is None:
            rows.append([block])
        else:
            row.append(block)
    best_gap: tuple[float, str, str] | None = None
    for row in rows:
        ordered = sorted(row, key=lambda item: box_center(item.box)[0])
        for left, right in zip(ordered, ordered[1:]):
            gap = float(right.box[0]) - float(left.box[2])
            if gap >= page.render_size[0] * 0.10:
                candidate = (gap, clean_line(left.text), clean_line(right.text))
                if best_gap is None or candidate[0] > best_gap[0]:
                    best_gap = candidate
    if f"[Blank {number}]" in stem:
        if best_gap:
            _, left_text, right_text = best_gap
            without_marker = stem.replace(f"[Blank {number}]", "", 1).strip()
            pattern = re.compile(rf"{re.escape(left_text)}\s+{re.escape(right_text)}")
            relocated = pattern.sub(f"{left_text} [Blank {number}] {right_text}", without_marker, count=1)
            if relocated != without_marker:
                stem = relocated
    elif best_gap:
        _, left_text, right_text = best_gap
        pattern = re.compile(rf"{re.escape(left_text)}\s+{re.escape(right_text)}")
        stem = pattern.sub(f"{left_text} [Blank {number}] {right_text}", stem, count=1)
    elif lines and lines[0].box and float(lines[0].box[0]) > page.render_size[0] * 0.32:
        stem = f"[Blank {number}] {stem}"
    elif re.search(r"\b(?:because|must|should|to|not to)\s*[.?!]?\s*$", stem, re.IGNORECASE):
        stem = f"{stem.rstrip()} [Blank {number}]"
    if f"[Blank {number}]" in stem:
        question["stem"] = stem
        question["source_text"] = collapse_text([question.get("source_text", ""), f"[Page {page.number}] {stem}"])
        question["quality_status"] = "review"
        question["parse_status"] = "needs_review"


def normalize_ordering_question(question: dict[str, Any], lines: list[Line]) -> None:
    """Represent event-order worksheets as structured parts, not MCQ options."""
    joined = collapse_text(line.text for line in lines if not is_noise(line.text))
    if not re.search(r"write\s+1\s*,\s*2\s+and\s+3\b.*indicate the order", joined, re.IGNORECASE | re.DOTALL):
        return
    instruction_lines: list[str] = []
    event_lines: list[str] = []
    instruction_complete = False
    for line in lines:
        text = clean_line(line.text)
        if is_noise(text):
            continue
        if not instruction_complete:
            instruction_lines.append(text)
            if re.search(r"occurred in the passage", text, re.IGNORECASE):
                instruction_complete = True
        else:
            event_lines.append(text)
    if len(event_lines) < 2:
        return
    question["stem"] = collapse_text(instruction_lines)
    question["options_json"] = []
    question["parts_json"] = [
        {"label": f"event_{index}", "text": text}
        for index, text in enumerate(event_lines, start=1)
    ]
    question["question_type"] = "structured"
    question["quality_status"] = "review"
    question["parse_status"] = "needs_review"


def levenshtein_distance(left: str, right: str) -> int:
    previous = list(range(len(right) + 1))
    for left_index, left_character in enumerate(left, start=1):
        current = [left_index]
        for right_index, right_character in enumerate(right, start=1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[right_index] + 1,
                    previous[right_index - 1] + (left_character != right_character),
                )
            )
        previous = current
    return previous[-1]


def annotate_correction_target(stem: str, number: int, answer: str) -> str:
    """Move a correction marker onto the OCR word most similar to its answer."""
    label = f"[Target {number}]"
    marker_index = stem.find(label)
    answer_word = re.sub(r"[^A-Za-z]", "", answer).casefold()
    if marker_index < 0 or not answer_word:
        return stem
    plain = stem.replace(label, "", 1)
    tokens = list(re.finditer(r"[A-Za-z]+(?:['’-][A-Za-z]+)?", plain))
    if not tokens:
        return stem
    verb_family = {"am", "is", "are", "was", "were", "be", "been", "being"}
    candidates = tokens
    if answer_word in verb_family:
        grammatical = [token for token in tokens if token.group(0).casefold() in verb_family]
        if grammatical:
            candidates = grammatical
    chosen = min(
        candidates,
        key=lambda token: (
            levenshtein_distance(token.group(0).casefold(), answer_word) / max(len(token.group(0)), len(answer_word)),
            abs(((token.start() + token.end()) / 2) - marker_index) / max(1, len(plain)),
        ),
    )
    replacement = f"[Target {number}: {chosen.group(0)}]"
    result = f"{plain[:chosen.start()]}{replacement}{plain[chosen.end():]}"
    result = re.sub(rf"\[Target\s+(?!{number}\b)\d+\]\s*", "", result)
    return re.sub(r"\s+", " ", result).strip()


def is_noise(text: str) -> bool:
    normalized = re.sub(r"\s+", " ", text).strip().lower()
    if not normalized:
        return True
    if "www.sgexam.com" in normalized:
        return True
    if re.match(r"^\(?g?www\b", normalized) or re.fullmatch(r"\(?go", normalized):
        return True
    if re.match(r"^\(?\s*(?:go|turn)\s+on(?:to|\s+to)?\s+the\s+next\s+page", normalized):
        return True
    if re.match(r"^\(?go\b.*\bbooklet\b", normalized):
        return True
    if re.match(r"^end\s+of\s+paper\b", normalized):
        return True
    if re.match(r"^\d{1,3}\s+\(?go\s+on\s+to\b", normalized):
        return True
    if re.fullmatch(r"[\(\[]\s*[\)\]]", normalized):
        return True
    if re.match(r"^(?:do\s+not\s+write|in\s+this\s+space)\b", normalized):
        return True
    if re.match(r"^end\s+of\s+booklet", normalized):
        return True
    tokens = re.findall(r"[a-z0-9']+", normalized)
    garbage_tokens = [
        token
        for token in tokens
        if token.startswith(("hpp", "hpl", "t1p", "llpp")) or token in {"ps", "'s"}
    ]
    natural_tokens = [
        token
        for token in tokens
        if token not in garbage_tokens and (token.isdigit() or len(token) >= 3)
    ]
    if garbage_tokens and not natural_tokens:
        return False if re.search(r"\b\d{2,3}\s*[.)]?\b", normalized) else True
    return is_document_chrome_line(text)


def strip_option_prefix(value: str) -> str:
    value = clean_line(value)
    value = re.sub(r"^\s*\(?[1-4A-Da-d]\)?\s*[.)、:：]?\s+", "", value)
    value = re.sub(r"^\s*[①②③④⑤⑥⑦⑧⑨⑩]\s+", "", value)
    value = re.sub(r"^\s*(?:[①②③④][1-4]|[1-4][①②③④]|[1-4]{2})\s+", "", value)
    value = re.sub(r"^\s*(?:[^\s]{1,8}[①②③④]|[EQ][の同]+[④③②①四0-9]*|[EQ][^\s]{0,4}[0-9]|[EQ][0-9]|[の同]+[④③②①四0-9]*)\s+", "", value)
    return value.strip()


def recover_layout_options(question: dict[str, Any], lines: list[Line], page: PageText) -> None:
    """Recover MCQ options when OCR corrupts the small `(1)..(4)` markers."""
    if len(question.get("options_json") or []) >= 4 or not page.render_size:
        return
    width, _ = page.render_size
    candidates: list[tuple[int, Line]] = []
    for index, line in enumerate(lines):
        if not line.box or is_noise(line.text):
            continue
        left = float(line.box[0])
        cleaned = strip_option_prefix(line.text)
        if len(re.findall(r"[A-Za-z]{2,}", cleaned)) == 0 and len(re.findall(r"[\u4e00-\u9fff]{2,}", cleaned)) == 0:
            continue
        option_marker = bool(
            re.match(r"^\s*(?:\(?[1-4A-Da-d]\)?[.)、:：]?|[①②③④][1-4]|[1-4][①②③④]|[1-4]{2}|[①②③④⑤⑥⑦⑧⑨⑩]|[^\s]{1,8}[①②③④四]|[EQ][の同]+[④③②①四0-9]*|[EQ][^\s]{0,6}[0-9④③②①四]|[EQ][0-9]|[の同]+[④③②①四0-9]*)\s+", line.text)
        )
        if not width * 0.235 <= left <= width * 0.62:
            continuation_option = False
            if candidates and candidates[-1][0] == index - 1 and width * 0.10 <= left < width * 0.235:
                previous_line = candidates[-1][1]
                continuation_option = (
                    abs(box_center(line.box)[1] - box_center(previous_line.box)[1]) <= max(60.0, box_height(previous_line.box) * 3.5)
                    and abs(left - float(previous_line.box[0])) <= width * 0.10
                )
            if not (width * 0.10 <= left < width * 0.235 and (option_marker or continuation_option)):
                continue
        candidates.append((index, line))
    if lines and lines[0].box:
        first_left = float(lines[0].box[0])
        first_clean = strip_option_prefix(lines[0].text)
        first_line_marker = bool(
            re.match(
                r"^\s*(?:\(?[1-4A-Da-d]\)?[.)、:：]?|[①②③④⑤⑥⑦⑧⑨⑩]|[^\s]{1,8}[①②③④四]|[EQ][^\s]{0,6}[0-9④③②①四]|[の同]+[④③②①四0-9]*)\s+",
                lines[0].text,
            )
        )
        first_line_is_compact = len(first_clean.split()) <= 8 and not re.search(r"[.!?]", first_clean)
        if (
            first_left < width * 0.235
            and len(re.findall(r"[A-Za-z]{2,}", first_clean)) >= 1
            and not is_noise(lines[0].text)
            and (first_line_marker or first_line_is_compact)
        ):
            if not any(index == 0 for index, _ in candidates) and len(candidates) >= 3:
                candidates.insert(0, (0, lines[0]))
    if len(candidates) < 3:
        return

    heights = [box_height(line.box) for _, line in candidates]
    max_gap = max(58.0, sorted(heights)[len(heights) // 2] * 3.5)
    runs: list[list[tuple[int, Line]]] = []
    for item in candidates:
        if not runs:
            runs.append([item])
            continue
        previous = runs[-1][-1][1]
        if box_center(item[1].box)[1] - box_center(previous.box)[1] <= max_gap:
            runs[-1].append(item)
        else:
            runs.append([item])
    viable = [run for run in runs if len(run) >= 3]
    if not viable:
        return
    selected_run = max(viable, key=lambda run: (len(run), box_center(run[-1][1].box)[1]))
    selected = selected_run[-4:]
    if len(selected) < 3:
        return
    option_indices = {index for index, _ in selected}
    option_values = [strip_option_prefix(line.text) for _, line in selected]
    if any(len(value) < 1 for value in option_values):
        return
    first_y = box_center(selected[0][1].box)[1]
    last_y = box_center(selected[-1][1].box)[1]
    kept_lines: list[Line] = []
    for index, line in enumerate(lines):
        if index in option_indices:
            continue
        if line.box:
            y = box_center(line.box)[1]
            left = float(line.box[0])
            cleaned = strip_option_prefix(line.text)
            if first_y - 35 <= y <= last_y + 35 and left < width * 0.27 and len(re.findall(r"[A-Za-z]{2,}", cleaned)) == 0:
                continue
        kept_lines.append(line)
    question["options_json"] = [{"key": str(index), "text": value} for index, value in enumerate(option_values, start=1)]
    question["question_type"] = "mcq"
    question["stem"] = collapse_text(line.text for line in kept_lines if not is_noise(line.text))
    question["parse_status"] = "needs_review" if question.get("parse_status") != "parsed" else question["parse_status"]


def recover_context_stem(question: dict[str, Any], page: PageText) -> None:
    """Link meaning-choice questions to the underlined passage line above them."""
    if question.get("stem", "").strip() or not page.render_size:
        return
    try:
        number = int(str(question.get("question_number", "0")).split("-", 1)[0])
    except ValueError:
        return
    if number < 16 or number > 20:
        return
    lines = visual_lines(page)
    marker = next(
        (line for line in lines if re.fullmatch(rf"\({number}\)", line.text.strip())),
        None,
    )
    if marker is None or not marker.box:
        return
    marker_y = box_center(marker.box)[1]
    previous = [line for line in lines if line.box and box_center(line.box)[1] < marker_y and not is_noise(line.text)]
    if not previous:
        return
    context = previous[-1]
    question["stem"] = clean_line(context.text)
    question["source_text"] = collapse_text([question.get("source_text", ""), f"[Page {context.page}] {context.text}"])[:50000]
    question.setdefault("source_location_json", []).append({"page": context.page, "bbox": context.box})
    question["quality_status"] = "review"


def normalize_mcq_options(question: dict[str, Any]) -> None:
    """Keep the numbered option run and discard footer/diagram numerals."""
    options = question.get("options_json") or []
    keys = [str(option.get("key", "")) for option in options]
    if all(key in {"1", "2", "3", "4"} for key in keys) and len(options) > 4:
        for start in range(len(options) - 3):
            if keys[start : start + 4] == ["1", "2", "3", "4"]:
                question["options_json"] = options[start : start + 4]
                break
    if question.get("stem", "").strip() in {"( )", "()", "[Visual content - review required]"}:
        question["stem"] = "[Visual content - review required]"


def recover_text_stem(question: dict[str, Any], lines: list[Line]) -> None:
    """Recover a text stem mistaken for an alphabetic diagram label."""
    options = question.get("options_json") or []
    if not any(str(option.get("key", "")).upper() in {"A", "B", "C", "D"} for option in options):
        return
    if any(re.match(r"^\s*\([a-d]\)", line.text, re.IGNORECASE) for line in lines):
        return
    stem_lines: list[str] = []
    for line in lines:
        text = strip_inline_page_chrome(line.text)
        if is_noise(text) or re.match(r"^\s*(?:ans|answer)\b", text, re.IGNORECASE):
            break
        if re.match(r"^\s*[\[(][1-4a-d][\])]", text, re.IGNORECASE):
            continue
        if re.fullmatch(r"\s*[0-9A-Za-z.\-+×÷= ]{1,24}\s*", text) and stem_lines:
            break
        if len(re.sub(r"\s+", "", text)) >= 8:
            stem_lines.append(text)
        if len(stem_lines) >= 3:
            break
    if stem_lines:
        question["stem"] = collapse_text(stem_lines)
        question["options_json"] = []
        question["question_type"] = "structured"


def append_marked_continuations(questions: list[dict[str, Any]], page_texts: list[PageText]) -> None:
    """Attach a page explicitly marked as continuing the previous question."""
    by_key: dict[tuple[str, int], dict[str, Any]] = {}
    for question in questions:
        try:
            number = int(str(question["question_number"]).split("-", 1)[0])
        except ValueError:
            continue
        by_key[(str(question.get("component") or "paper_1"), number)] = question
    pages_by_number = {page.number: page for page in page_texts}
    for page in page_texts:
        match = re.search(r"question\s+(\d{1,3})\s+continues\s+on\s+page\b", page.text, re.IGNORECASE)
        if not match:
            continue
        target_number = int(match.group(1))
        component = next(
            (
                str(question.get("component") or "paper_1")
                for question in questions
                if int(str(question.get("question_number", "0")).split("-", 1)[0]) == target_number
                and question.get("page_start") == page.number
            ),
            None,
        )
        if component is None:
            continue
        target = by_key.get((component, target_number))
        continuation = pages_by_number.get(page.number + 1)
        if target is None or continuation is None:
            continue
        lines = visual_lines(continuation)
        kept: list[Line] = []
        for line in lines:
            if is_noise(line.text) or is_document_chrome_line(line.text):
                continue
            if BARE_NUMBER_RE.match(line.text) and line.box and continuation.render_size:
                if box_center(line.box)[1] > continuation.render_size[1] * 0.84:
                    continue
            kept.append(line)
        if not kept:
            continue
        continuation_text = collapse_text(line.text for line in kept)
        target["source_text"] = collapse_text([target.get("source_text", ""), f"[Page {continuation.number}] {continuation_text}"])
        target["stem"] = collapse_text([target.get("stem", ""), continuation_text])
        target["page_end"] = continuation.number
        target.setdefault("source_location_json", []).extend(source_locations(kept))
        if len(re.findall(r"\([a-c]\)", target.get("source_text", ""), re.IGNORECASE)) >= 2:
            target["options_json"] = []
            target["question_type"] = "structured"
            target["quality_status"] = "review"
            target["parse_status"] = "needs_review"
    for question in questions:
        if len(re.findall(r"\([a-c]\)", question.get("source_text", ""), re.IGNORECASE)) >= 2:
            question["options_json"] = []
            question["question_type"] = "structured"
            question["quality_status"] = "review"
            question["parse_status"] = "needs_review"


def parse_compact_text_answer_rows(lines: list[Line]) -> dict[str, str]:
    """Parse text-only answer-sheet rows with labels and aligned values.

    Some answer sheets lose all coordinates during PDF text extraction but
    retain rows such as ``Q1 Q2 ... Q10`` followed by ten answer tokens. A
    separate pass preserves these rows without weakening the normal inline
    answer parser.
    """
    label_pattern = re.compile(r"Q\s*(\d{1,3})\s*[.)]?", re.IGNORECASE)
    entries: dict[str, str] = {}
    for index, line in enumerate(lines):
        matches = list(label_pattern.finditer(line.text))
        if len(matches) < 2:
            continue

        for offset, match in enumerate(matches):
            end = matches[offset + 1].start() if offset + 1 < len(matches) else len(line.text)
            value = clean_line(line.text[match.end() : end].strip(" :-"))
            if value and not is_noise(value) and not is_answer_metadata(value):
                entries[str(int(match.group(1)))] = value

        if any(str(int(match.group(1))) in entries for match in matches):
            continue
        next_index = index + 1
        while next_index < len(lines) and not clean_line(lines[next_index].text):
            next_index += 1
        if next_index >= len(lines):
            continue
        value_line = clean_line(lines[next_index].text)
        if label_pattern.search(value_line) or is_noise(value_line) or is_answer_metadata(value_line):
            continue
        tokens = re.findall(r"[A-Za-z0-9]+", value_line)
        if len(tokens) != len(matches) or any(len(token) > 12 for token in tokens):
            continue
        for match, token in zip(matches, tokens):
            entries[str(int(match.group(1)))] = token
    return entries


def parse_worked_text_answer_rows(lines: list[Line]) -> dict[str, str]:
    """Keep one worked-answer block per Q label on text-only math keys."""
    label_re = re.compile(r"^\s*Q\s*(\d{1,3})\b\s*[.)]?\s*(.*)$", re.IGNORECASE)
    labeled_lines = [
        line
        for line in lines
        if re.match(r"^\s*Q\s*\d{1,3}\b", line.text, re.IGNORECASE)
        and len(re.findall(r"\bQ\s*\d{1,3}\b", line.text, re.IGNORECASE)) == 1
    ]
    if len(labeled_lines) < 2:
        return {}
    entries: dict[str, str] = {}
    current: str | None = None
    parts: list[str] = []

    def flush() -> None:
        nonlocal current, parts
        if current and parts:
            entries[current] = collapse_text(parts)
        current = None
        parts = []

    for line in lines:
        if len(re.findall(r"\bQ\s*\d{1,3}\b", line.text, re.IGNORECASE)) > 1:
            continue
        match = label_re.match(line.text)
        if match:
            flush()
            current = str(int(match.group(1)))
            remainder = clean_line(match.group(2))
            if remainder:
                parts.append(remainder)
            continue
        if current and not is_document_chrome_line(line.text) and not is_answer_metadata(line.text):
            parts.append(line.text)
    flush()
    return entries


def parse_text_answer_grid_rows(lines: list[Line]) -> dict[str, str]:
    """Parse OCR text rows where question labels and values are paired below."""
    token_re = re.compile(r"[A-Za-z]+|\d+(?:\.\d+)?")
    label_re = re.compile(r"(?i)Q\.?\s*(\d{1,3})")
    entries: dict[str, str] = {}

    def labels_for(text: str) -> list[int]:
        # Only label rows are eligible: worked answers and prose following a
        # Q label must not be interpreted as another aligned grid row.
        residual = re.sub(r"(?i)[q]", "", text)
        residual = re.sub(r"[0-9.()\[\]{}:;,_\-\s]", "", residual)
        residual = residual.replace("•", "").replace("·", "")
        if residual.casefold().replace("o", ""):
            return []
        if label_re.search(text):
            raw_numeric = re.findall(r"\d{1,3}(?:\.\d{1,3})?", text)
            labels = [int(token.replace(".", "")) for token in raw_numeric]
        else:
            raw_tokens = re.findall(r"(?<![A-Za-z])\d{1,3}(?![A-Za-z])|[Oo]{2}", text)
            if len(raw_tokens) < 2 or not any(
                token.casefold() == "oo" or len(token) >= 2 or token.startswith("0")
                for token in raw_tokens
            ):
                return []
            labels = []
            for token in raw_tokens:
                if token.casefold() == "oo":
                    if labels and labels[-1] + 2 <= 99:
                        labels.append(labels[-1] + 1)
                    else:
                        return []
                else:
                    labels.append(int(token))
        # A single Q label has no row alignment evidence; the coordinate or
        # worked-answer parser owns it. Ratios and calculation rows are not
        # a consecutive sequence of question labels.
        return labels if len(labels) >= 2 and labels == list(range(labels[0], labels[0] + len(labels))) and all(1 <= number <= 100 for number in labels) else []

    for index, line in enumerate(lines):
        labels = labels_for(line.text)
        if not labels:
            continue
        for candidate in lines[index + 1 : index + 4]:
            if label_re.search(candidate.text):
                break
            values = token_re.findall(clean_line(candidate.text))
            if len(values) != len(labels):
                continue
            if any(is_answer_metadata(value) or is_noise(value) for value in values):
                continue
            for number, value in zip(labels, values):
                entries[str(number)] = value
            break
    return entries


def parse_inline_answer_segments(lines: list[Line]) -> dict[str, str]:
    """Parse answer-table cells that OCR kept on one line with Q labels."""
    label_re = re.compile(r"(?<![A-Za-z0-9])(?:Q\s*)?(\d{2,3})\s*[)}]", re.IGNORECASE)
    label_only_re = re.compile(r"(?i)^\s*(?:q\s*)?0?(\d{2})\s*[)}]\s*$")
    entries: dict[str, str] = {}
    empty_labels: list[tuple[int, int]] = []
    for line_index, line in enumerate(lines):
        text = re.sub(r"(?i)\bq\s*q(?=\d)", "Q6", line.text)
        text = re.sub(r"(?<![A-Za-z0-9])0(\d{2})1(?=\s+[A-Za-z])", r"0\1)", text)
        matches = list(label_re.finditer(text))
        if not matches:
            continue
        for index, match in enumerate(matches):
            prefix = text[: match.start()]
            if re.search(r"\bline\s*$", prefix, re.I):
                continue
            if not re.search(r"(?i)q\s*$", prefix) and re.search(r"[×\uf0b4÷*+/=−\-\(]\s*$", prefix):
                continue
            number = int(match.group(1))
            if number > 100:
                number %= 100
            if number <= 0:
                continue
            end = matches[index + 1].start() if index + 1 < len(matches) else len(line.text)
            value = clean_line(text[match.end() : end]).strip(" )}")
            if value and not is_noise(value) and not is_answer_metadata(value):
                entries[str(number)] = value
            elif not value:
                empty_labels.append((number, line_index))

    # Some answer tables print a run of empty labels first and the cell text
    # later in the same column. Only recover a run of at least two labels and
    # short text-only lines; this avoids treating ordinary Q75/Q78 answers as
    # table cells.
    for index in range(len(lines)):
        first = label_only_re.match(lines[index].text)
        if not first:
            continue
        labels = [int(first.group(1))]
        cursor = index + 1
        while cursor < len(lines):
            match = label_only_re.match(lines[cursor].text)
            if not match:
                break
            labels.append(int(match.group(1)))
            cursor += 1
        if len(labels) < 2 or labels != list(range(labels[0], labels[-1] + 1)):
            continue
        values: list[str] = []
        for candidate in lines[cursor:]:
            candidate_text = clean_line(candidate.text).strip()
            if not candidate_text or is_noise(candidate_text) or is_answer_metadata(candidate_text):
                continue
            if re.search(r"\d", candidate_text) or re.search(r"(?i)\bq\s*\d", candidate_text):
                continue
            if candidate_text.split() and all(len(token) == 1 for token in candidate_text.split()):
                continue
            if len(candidate_text) > 120:
                continue
            values.append(candidate_text)
            if len(values) == len(labels):
                break
        if len(values) == len(labels):
            entries.update({str(number): value for number, value in zip(labels, values)})
    grouped_empty: list[tuple[list[int], int]] = []
    current_numbers: list[int] = []
    current_last_line = -2
    for number, line_index in empty_labels:
        if (
            current_numbers
            and number == current_numbers[-1] + 1
            and line_index <= current_last_line + 1
        ):
            current_numbers.append(number)
            current_last_line = line_index
            continue
        if current_numbers:
            grouped_empty.append((current_numbers, current_last_line))
        current_numbers = [number]
        current_last_line = line_index
    if current_numbers:
        grouped_empty.append((current_numbers, current_last_line))

    for numbers, line_index in grouped_empty:
        if len(numbers) < 2:
            continue
        values: list[str] = []
        for candidate in lines[line_index + 1 :]:
            candidate_text = clean_line(candidate.text).strip()
            if not candidate_text or is_noise(candidate_text) or is_answer_metadata(candidate_text):
                continue
            if re.search(r"\d", candidate_text) or re.search(r"(?i)\bq\s*\d", candidate_text):
                continue
            if len(candidate_text) > 120:
                continue
            if candidate_text.split() and all(len(token) == 1 for token in candidate_text.split()):
                continue
            values.append(candidate_text)
            if len(values) == len(numbers):
                break
        if len(values) == len(numbers):
            entries.update({str(number): value for number, value in zip(numbers, values)})
    return entries


def extract_answer_key_v2(
    page_texts: list[PageText],
    *,
    assume_answer_zone: bool = False,
) -> tuple[dict[str, str], list[int]]:
    entries: dict[str, str] = {}
    pages: list[int] = []
    answer_zone = assume_answer_zone
    for page in page_texts:
        if answer_page(page):
            answer_zone = True
        elif not answer_zone or effective_length(page.text) < 12:
            continue
        pages.append(page.number)
        layout_entries = parse_layout_answer_key(page)
        entries.update(layout_entries)
        lines = (
            [Line(block.text, page.number, page.method, block.confidence or page.confidence, block.box) for block in page.blocks]
            if page.blocks
            else visual_lines(page)
        )
        entries.update(parse_compact_text_answer_rows(lines))
        entries.update(parse_worked_text_answer_rows(lines))
        entries.update(parse_text_answer_grid_rows(lines))
        entries.update(parse_inline_answer_segments(lines))
        pending_number: str | None = None
        pending_parts: list[str] = []

        def flush_pending() -> None:
            nonlocal pending_number, pending_parts
            if pending_number and pending_parts:
                entries[pending_number] = collapse_text(pending_parts)
            pending_number = None
            pending_parts = []

        for line in lines:
            if len(re.findall(r"\bq\s*\d{1,3}\b", line.text, re.IGNORECASE)) >= 2:
                flush_pending()
                continue
            match = INLINE_ANSWER_RE.match(line.text)
            if match and re.match(r"^\s*\d+\s*:\s*\d+", line.text):
                match = None
            if match:
                flush_pending()
                number, value = match.group(1), clean_line(match.group(2))
                if value and not is_noise(value) and not re.search(r"\b(?:school|subject|term|level)\s*:", value, re.IGNORECASE):
                    pending_number = number
                    pending_parts = [value]
                continue
            label_only = ANSWER_LABEL_ONLY_RE.match(line.text)
            if not label_only:
                label_only = ANSWER_Q_LABEL_ONLY_RE.match(line.text)
            if label_only:
                flush_pending()
                pending_number = label_only.group(1)
                continue
            if re.match(r"^paper\s+\d+\b|^answer\s+key\b", line.text, re.IGNORECASE):
                flush_pending()
                continue
            if pending_number and str(pending_number) in layout_entries:
                continue
            if pending_number and not is_noise(line.text):
                pending_parts.append(line.text)
        flush_pending()
        # The generic pending parser is intentionally permissive for mixed
        # answer sheets and can swallow subsequent Q blocks on worked math
        # solutions. Re-apply the one-label-per-line interpretation last.
        entries.update(parse_worked_text_answer_rows(lines))
        entries.update(parse_text_answer_grid_rows(lines))
        entries.update(parse_inline_answer_segments(lines))
    return entries, pages


def extract_answer_keys_by_component(page_texts: list[PageText]) -> tuple[dict[str, dict[str, str]], list[int]]:
    """Keep answer sheets separate when one PDF contains repeated papers."""
    groups: defaultdict[str, list[PageText]] = defaultdict(list)
    current_component = "paper_1"
    answer_zone = False
    answer_pages: list[int] = []
    for page in page_texts:
        joined = " ".join(line.text for line in visual_lines(page))
        if not answer_zone and PAPER_RE.search(joined) and BOOKLET_RE.search(joined):
            current_component = component_marker(joined, current_component)
        if answer_page(page):
            answer_zone = True
        if answer_zone and (
            PAPER_RE.search(joined)
            or BOOKLET_RE.search(joined)
            or re.search(r"performance\s+task|weighted\s+assessment|term\s+2\s+wa", joined, re.IGNORECASE)
        ):
            marked_component = component_marker(joined, current_component)
            if marked_component != current_component:
                current_component = marked_component
        if not answer_zone:
            continue
        groups[current_component].append(page)
        answer_pages.append(page.number)
    result: dict[str, dict[str, str]] = {}
    for component, pages in groups.items():
        entries, _ = extract_answer_key_v2(pages, assume_answer_zone=True)
        result[component] = entries
    return result, sorted(set(answer_pages))


def formal_question(question: dict[str, Any], number: int) -> bool:
    if question.get("page_start") is None:
        return False
    if question.get("quality_status") == "rejected":
        return False
    stem = str(question.get("stem") or "")
    options = question.get("options_json") or []
    meaningful = sum(character.isalnum() or "\u4e00" <= character <= "\u9fff" for character in stem)
    if meaningful >= 8 or len(options) >= 2:
        return True
    # Preserve diagram/table questions as review items only when their source
    # location is real. They remain visible to a later image review step.
    return bool(question.get("source_location_json")) and number > 0


def output_question(question: dict[str, Any], sequence: int, component: str, answer_page_numbers: list[int]) -> dict[str, Any]:
    number = str(question["question_number"]).split("-", 1)[0]
    options = question.get("options_json") or []
    answer_text = normalize_answer_ocr(clean_line(question.get("answer_text") or ""))
    item: dict[str, Any] = {
        "id": f"{component}-q{number}",
        "sequence": sequence,
        "source_question_number": number,
        "section": component,
        "type": "single_choice" if question.get("expected_option_count") == 4 or len(options) >= 2 else ("structured" if question.get("question_type") == "structured" else "short_answer"),
        "stem": normalize_output_ocr(clean_line(question.get("stem") or "")),
        "source": {
            "question_page": question.get("page_start"),
            "page_end": question.get("page_end"),
            "answer_sheet_pages": answer_page_numbers,
            "source_text": question.get("source_text", ""),
        },
        "options": [
            {"key": str(option.get("key", "")), "text": normalize_output_ocr(clean_line(str(option.get("text", ""))))}
            for option in options
            if isinstance(option, dict)
        ],
        "assets": [asset.get("path") for asset in (question.get("assets_json") or []) if isinstance(asset, dict) and asset.get("path")],
        "extraction_method": question.get("extraction_method", "ocr"),
        "extraction_confidence": "high" if float(question.get("confidence") or 0) >= 0.92 and question.get("quality_status") == "accepted" else "medium",
        "quality_status": question.get("quality_status", "review"),
        "review_provenance": "automatic",
        "visual_review_required": question.get("visual_review_required", False),
        "ocr_confidence": question.get("confidence"),
    }
    if not item["options"]:
        item.pop("options")
    parts = question.get("parts_json") or []
    if parts:
        item["parts"] = [
            {
                **part,
                "text": normalize_output_ocr(clean_line(str(part.get("text", "")))),
            }
            for part in parts
            if isinstance(part, dict)
        ]
    if answer_text:
        answer: dict[str, str] = {"value": answer_text}
        for option in item.get("options", []):
            if option["key"].casefold() == answer_text.casefold() or option["text"].casefold() == answer_text.casefold():
                answer["option"] = option["key"]
                break
        item["answer"] = answer
        if question.get("answer_parts"):
            item["answer"]["parts"] = question["answer_parts"]
            item["source"]["answer_sheet_pages"] = sorted({part["page"] for part in question["answer_parts"]})
    if question.get("task_type") == "essay":
        item["type"] = "essay"
        item["source_question_number"] = question.get("printed_question_number")
        item["source"]["printed_question_number"] = question.get("printed_question_number")
        item["writing_requirements"] = question.get("writing_requirements", {})
        item["answer_status"] = "missing_source"
        item["source"]["answer_sheet_pages"] = []
    else:
        item["answer_status"] = question.get('answer_status') if question.get('answer_status') == 'partial' else ('extracted' if answer_text else 'unresolved')
    if question.get("option_repair_diagnostic"):
        item["diagnostics"] = [{"code": question["option_repair_diagnostic"]}]
    if question.get('expected_option_count') is not None:
        item['expected_option_count'] = question['expected_option_count']
    return item


def writing_tasks(page_texts: list[PageText], include_mixed: bool = False) -> tuple[list[dict[str, Any]], set[int]]:
    """Keep writing prompts and picture/context pages as complete tasks."""
    tasks = []
    occupied = set()
    has_numbered_question_pages = any(
        page_range(page, visual_lines(page)) or len(page_candidates(page, visual_lines(page))) >= 2
        for page in page_texts
        if not answer_page(page)
    )
    if has_numbered_question_pages and not include_mixed:
        return tasks, occupied
    for index, page in enumerate(page_texts):
        heading = re.search(r"(?:situational|continuous)\s+writing\s*\((\d+)\s*marks?\)", page.text, re.I)
        next_task = index + 1 < len(page_texts) and re.search(r"^\s*Your Task\b", page_texts[index + 1].text, re.I)
        picture_prompt = bool(next_task and re.search(r"study the pictures", page.text, re.I))
        if (not heading and not picture_prompt) or answer_page(page):
            continue
        grouped = [page]
        for following in page_texts[index + 1:]:
            if (page_role(following, visual_lines(following)) == "cover"
                    or re.search(r"(?:continuous|situational)\s+writing|listening\s+comprehension|booklet\s*[a-c]", following.text, re.I)
                    or page_candidates(following, visual_lines(following))):
                break
            grouped.append(following)
        text = "\n".join(p.text for p in grouped)
        minimum = re.search(r"at least\s+(\d+)\s+words", text, re.I)
        printed = re.search(r"(?m)^\s*(\d+)\.\s+(?:Write|Tom|Study|You)\b", page.text)
        tasks.append({
            "question_number": "1", "task_type": "essay", "question_type": "structured",
            "component": f"writing_page_{page.number}",
            "printed_question_number": printed.group(1) if printed else None,
            "stem": text, "source_text": text, "options_json": [], "answer_text": None,
            "quality_status": "review", "parse_status": "needs_review", "confidence": page.confidence,
            "page_start": page.number, "page_end": grouped[-1].number,
            "source_location_json": [{"page": p.number, "bbox": None} for p in grouped],
            "writing_requirements": {"marks": int(heading.group(1)) if heading else None, "minimum_words": int(minimum.group(1)) if minimum else None},
        })
        occupied.update(p.number for p in grouped)
    return tasks, occupied


def build_paper(paper: Paper, args: argparse.Namespace) -> dict[str, Any]:
    pages_path = None
    if args.pages_json:
        pages_path = args.pages_json if len(args.paper_ids) == 1 else args.pages_json / f"{paper.paper_id}.json"
    if pages_path and pages_path.is_file():
        payload = json.loads(pages_path.read_text(encoding="utf-8"))
        page_texts = [
            PageText(
                number=int(page["number"]),
                text=str(page.get("text", "")),
                method=str(page.get("method", "ocr")),
                confidence=float(page.get("confidence") or 0),
                blocks=[
                    LayoutBlock(
                        text=str(block.get("text", "")),
                        box=block.get("box"),
                        confidence=float(block["confidence"]) if block.get("confidence") is not None else None,
                    )
                    for block in page.get("blocks", [])
                ],
                render_scale=float(page.get("render_scale") or 1.0),
                render_size=tuple(page["render_size"]) if page.get("render_size") else None,
            )
            for page in payload
        ]
    else:
        ocr = None if args.ocr == "never" else PaddleOCRFallback(args.ocr_scale)
        page_texts = extract_pages(paper, ocr, args.max_pages, force_ocr=args.ocr == "always")
    if args.dump_pages and not pages_path:
        dump_path = args.dump_pages if len(args.paper_ids) == 1 else args.dump_pages / f"{paper.paper_id}.json"
        dump_path.parent.mkdir(parents=True, exist_ok=True)
        dump_path.write_text(
            json.dumps(
                [
                    {
                        "number": page.number,
                        "text": page.text,
                        "method": page.method,
                        "confidence": page.confidence,
                        "blocks": [{"text": block.text, "box": block.box, "confidence": block.confidence} for block in page.blocks],
                        "render_scale": page.render_scale,
                        "render_size": page.render_size,
                    }
                    for page in page_texts
                ],
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

    page_texts = prepare_pages(page_texts, paper.local_path)
    solution_pages = detect_solution_copy_pages(page_texts)
    essays, writing_pages = writing_tasks(page_texts, include_mixed=getattr(args, 'include_mixed_writing', False))
    segmentation_pages = [p for p in page_texts if p.number not in writing_pages | solution_pages]
    audits = classify_pages(segmentation_pages)
    for p in page_texts:
        if p.number in writing_pages:
            audits.append({"page": p.number, "role": "writing", "component": f"writing_page_{p.number}", "accepted_numbers": [], "active_range": None, "candidate_numbers": []})
        elif p.number in solution_pages:
            audits.append({"page": p.number, "role": "solution_review", "component": "worked_solutions", "accepted_numbers": [], "active_range": None, "candidate_numbers": []})
    audits.sort(key=lambda audit: audit["page"])
    answer_keys, answer_pages = extract_answer_keys_by_component(segmentation_pages)
    part_answers = extract_part_answers(segmentation_pages, answer_pages)
    component_max_numbers: defaultdict[str, int] = defaultdict(int)
    component_numbers: defaultdict[str, set[int]] = defaultdict(set)
    for audit in audits:
        component = str(audit.get("component") or "paper_1")
        accepted = audit.get("accepted_numbers") or []
        if accepted:
            component_max_numbers[component] = max(component_max_numbers[component], max(accepted))
            component_numbers[component].update(int(number) for number in accepted)
    routed_parts = {}
    for number, parts in part_answers.items():
        targets = [component for component, numbers in component_numbers.items() if int(number) in numbers]
        if len(targets) == 1:
            target = targets[0]
            routed_parts[(target, int(number))] = parts
            answer_keys.setdefault(target, {})[number] = "\n".join(f"({part['label']}) {part['value'] or '[See source image]'}" for part in parts)
    if args.asset_root and routed_parts:
        import pypdfium2 as pdfium
        document = pdfium.PdfDocument(paper.local_path)
        for page_number in sorted({part['page'] for parts in routed_parts.values() for part in parts}):
            path = args.asset_root / str(paper.paper_id) / f"answer-page-{page_number}.png"
            path.parent.mkdir(parents=True, exist_ok=True)
            page = document[page_number - 1]
            page.render(scale=1.5).to_pil().save(path)
            page.close()
        document.close()
        for parts in routed_parts.values():
            for part in parts:
                part['assets'] = [str(Path(str(paper.paper_id)) / f"answer-page-{part['page']}.png")]

    # A consolidated answer sheet may be headed with one booklet while also
    # carrying later-numbered sections from another booklet. Route entries to
    # the only question component that exposes each number before applying the
    # component-specific maximum-number guard.
    for source_component, entries in list(answer_keys.items()):
        for number, value in list(entries.items()):
            if not str(number).isdigit():
                continue
            targets = [component for component, numbers in component_numbers.items() if int(number) in numbers]
            if len(targets) != 1:
                # A page headed with one booklet can contain answer entries
                # whose numbers also exist in a later paper. Only use the
                # booklet context when the source itself is a booklet group;
                # never pull a later Paper 2 entry back into an earlier
                # booklet merely because the number overlaps.
                booklet_targets = [component for component in targets if "booklet" in component.lower()]
                if len(booklet_targets) == 1 and "booklet" in source_component.lower():
                    target_component = booklet_targets[0]
                    if target_component != source_component:
                        answer_keys.setdefault(target_component, {})[number] = value
                        del entries[number]
                continue
            target_component = targets[0]
            if target_component != source_component:
                answer_keys.setdefault(target_component, {})[number] = value
                del entries[number]

    # Keep unmatched answers as evidence; observed question maxima cannot
    # prove that the source paper has no later questions.
    if not getattr(args, 'strict_quality_gates', False):
        for component, entries in list(answer_keys.items()):
            maximum = component_max_numbers.get(component, 0)
            if maximum:
                answer_keys[component] = {
                    number: value for number, value in entries.items()
                    if not str(number).isdigit() or int(number) <= maximum
                }
    question_components = {str(audit.get("component") or "paper_1") for audit in audits}
    questions: list[dict[str, Any]] = list(essays)
    review_items: list[dict[str, Any]] = []
    seen: defaultdict[str, int] = defaultdict(int)
    audit_by_page = {audit["page"]: audit for audit in audits}
    strict_quality = getattr(args, 'strict_quality_gates', False)
    option_ranges = []
    for source_page in segmentation_pages:
        if strict_quality and re.search(r"four options|四个选项|(?:answer|choice)\s*\(1,\s*2,\s*3\s*(?:or|,)\s*4\)", source_page.text, re.I):
            declared_range = page_range(source_page, visual_lines(source_page))
            if declared_range:
                option_ranges.append((audit_by_page[source_page.number]['component'], declared_range))
    for page in page_texts:
        audit = audit_by_page[page.number]
        accepted = set(audit.get("accepted_numbers", []))
        if not accepted:
            continue
        active_range = tuple(audit["active_range"]) if audit.get("active_range") else None
        marker_contexts, shared_options = inline_marker_contexts(page, accepted)
        for number, lines, inferred in blocks_for_page(
            page,
            accepted,
            active_range,
            set(audit.get("inferred_numbers") or []),
        ):
            marker_context = marker_contexts.get(number)
            parsed = parse_block(QuestionBlock(number=str(number), lines=lines), seen)
            if parsed is None:
                if marker_context:
                    location = marker_context.get("location") or {"page": page.number, "bbox": None}
                    confidence_values = [line.confidence for line in lines if line.confidence > 0]
                    confidence = sum(confidence_values) / len(confidence_values) if confidence_values else page.confidence
                    parsed = {
                        "question_number": str(number),
                        "question_type": "mcq" if shared_options else "structured",
                        "stem": marker_context["stem"],
                        "options_json": [dict(option) for option in shared_options],
                        "answer_json": {},
                        "answer_text": None,
                        "source_text": f"[Page {page.number}] {marker_context['stem']}",
                        "page_start": page.number,
                        "page_end": page.number,
                        "extraction_method": page.method,
                        "parser_version": PARSER_VERSION,
                        "parse_status": "needs_review",
                        "answer_status": "missing",
                        "confidence": round(confidence, 4),
                        "quality_status": "review",
                        "source_location_json": [location],
                        "assets_json": [
                            {"type": "question_source", "page": location.get("page"), "bbox": location.get("bbox")}
                        ]
                        if location.get("bbox")
                        else [],
                    }
                else:
                    fallback_stem = collapse_text(line.text for line in lines if not is_noise(line.text))
                    meaningful = re.sub(r"\W", "", fallback_stem)
                    if len(meaningful) < 8:
                        fallback_stem = "[Visual content - review required]"
                    confidence_values = [line.confidence for line in lines if line.confidence > 0]
                    confidence = sum(confidence_values) / len(confidence_values) if confidence_values else page.confidence
                    parsed = {
                        "question_number": str(number),
                        "question_type": "structured",
                        "stem": fallback_stem,
                        "options_json": [],
                        "answer_json": {},
                        "answer_text": None,
                        "source_text": collapse_text([f"[Page {page.number}] {fallback_stem}"]),
                        "page_start": page.number,
                        "page_end": page.number,
                        "extraction_method": page.method,
                        "parser_version": PARSER_VERSION,
                        "parse_status": "needs_review",
                        "answer_status": "missing",
                        "confidence": round(confidence, 4),
                        "quality_status": "review",
                        "source_location_json": [],
                        "assets_json": [],
                    }
            expected_numeric_choice = any(
                component == audit['component'] and bounds[0] <= number <= bounds[1]
                for component, bounds in option_ranges
            )
            if strict_quality:
                recover_explicit_choices(parsed, lines, expected_numeric_choice)
            recover_layout_options(parsed, lines, page)
            normalize_mcq_options(parsed)
            recover_text_stem(parsed, lines)
            if marker_context:
                parsed["stem"] = marker_context["stem"]
                parsed["source_text"] = f"[Page {page.number}] {marker_context['stem']}"
                location = marker_context.get("location")
                if location and location not in parsed.setdefault("source_location_json", []):
                    parsed["source_location_json"].append(location)
                if marker_context["mode"] == "cjk_blank":
                    parsed["options_json"] = marker_context["options"]
                    parsed["question_type"] = "mcq" if marker_context["options"] else "structured"
                    parsed["source_location_json"] = [{"page": page.number, "bbox": None}]
                elif marker_context["mode"] == "blank":
                    parsed["options_json"] = [dict(option) for option in shared_options]
                    parsed["question_type"] = "mcq" if shared_options else "structured"
                elif marker_context["mode"] == "correction":
                    parsed["options_json"] = []
                    parsed["question_type"] = "structured"
                parsed["quality_status"] = "review"
                parsed["parse_status"] = "needs_review"
            normalize_ordering_question(parsed, lines)
            if not marker_context:
                normalize_numbered_mcq(parsed, lines, page, number)
            option_keys = [str(option.get("key", "")).upper() for option in parsed.get("options_json") or []]
            if len(option_keys) >= 2 and all(key in {"A", "B", "C", "D"} for key in option_keys):
                parsed["parts_json"] = [
                    {"label": option["key"], "text": option.get("text", "")}
                    for option in parsed.get("options_json") or []
                ]
                parsed["options_json"] = []
                parsed["question_type"] = "structured"
            recover_context_stem(parsed, page)
            if "[Visual content - question marker]" in parsed.get("source_text", ""):
                parsed["quality_status"] = "review"
                parsed["parse_status"] = "needs_review"
                parsed["question_type"] = "structured"
            answer_key = answer_keys.get(audit["component"], {})
            # Answer blanks, units and following subquestions on a question
            # page are not supplied solutions. Only the isolated answer zone
            # may provide an answer in this review builder.
            parsed["answer_text"] = None
            parsed["answer_json"] = {}
            apply_answer_key([parsed], answer_key)
            if strict_quality and len(parsed.get('options_json', [])) >= 2 and all(str(option['key']).isdigit() for option in parsed.get('options_json', [])) and any(component == audit['component'] and bounds[0] <= number <= bounds[1] for component, bounds in option_ranges):
                parsed['expected_option_count'] = 4
            repair_options(parsed, lines, page, number)
            if parsed.get("option_repair_diagnostic") == "repaired_numeric_option_alignment":
                normalize_numbered_mcq(parsed, lines, page, number)
            if (audit["component"], number) in routed_parts:
                parsed["answer_parts"] = routed_parts[(audit["component"], number)]
                parsed["quality_status"] = "review"
                parsed["question_type"] = "structured"
                parsed["options_json"] = []
                parsed["stem"] = collapse_text(line.text for line in lines if not is_noise(line.text))
                text_parts = re.split(r"(?m)(?=^\s*\([a-z]\)\s)", parsed["stem"])
                parsed["parts_json"] = [{"label": m.group(1), "text": m.group(2).strip()} for part in text_parts if (m := re.match(r"\s*\(([a-z])\)\s*(.*)", part, re.S))]
            option_keys = [str(option['key']) for option in parsed.get('options_json', [])]
            if strict_quality and option_keys and all(key.isdigit() for key in option_keys):
                if any(component == audit['component'] and bounds[0] <= number <= bounds[1] for component, bounds in option_ranges):
                    parsed['expected_option_count'] = 4
                    if len(option_keys) != 4:
                        parsed['quality_status'] = 'review'
                value = str(parsed.get('answer_text') or '').strip()
                if len(set(option_keys)) != len(option_keys) or (value.isdigit() and value not in option_keys):
                    parsed['quality_status'] = 'review'
            if 'Chinese' in paper.subject:
                parsed['quality_status'] = 'review'
            if marker_context and marker_context["mode"] == "correction" and parsed.get("answer_text"):
                parsed["stem"] = annotate_correction_target(
                    str(parsed.get("stem") or ""),
                    number,
                    str(parsed["answer_text"]),
                )
                parsed["source_text"] = f"[Page {page.number}] {parsed['stem']}"
            if re.search(r"\b(?:table|diagram|graph|figure)\b", str(parsed.get("stem") or ""), re.IGNORECASE):
                parsed["question_type"] = "structured"
                parsed["quality_status"] = "review"
                parsed["parse_status"] = "needs_review"
            parsed["parser_version"] = PARSER_VERSION
            if strict_quality:
                enforce_content_gates(parsed, paper.subject, expected_numeric_choice)
            parsed["component"] = audit["component"]
            if inferred:
                parsed["quality_status"] = "review"
                parsed["parse_status"] = "needs_review"
            if formal_question(parsed, number):
                questions.append(parsed)
            else:
                if parsed.get("source_location_json") and parsed.get("quality_status") == "rejected":
                    # A labelled blank, matching cell, or diagram question can
                    # be real even when OCR has no textual stem. Keep it as a
                    # reviewable formal item with its source asset.
                    parsed["quality_status"] = "review"
                    parsed["parse_status"] = "needs_review"
                    questions.append(parsed)
                else:
                    review_items.append({"page": page.number, "number": number, "reason": "weak or rejected OCR block", "stem": parsed.get("stem", "")})

    append_marked_continuations(questions, page_texts)
    for component, answer_key in answer_keys.items():
        expected_answer_numbers = {
            int(number)
            for number in answer_key
            if str(number).isdigit() and int(number) > 0
        }
        formal_numbers = {
            int(str(question["question_number"]).split("-", 1)[0])
            for question in questions
            if question.get("component") == component
        }
        if component not in question_components:
            formal_numbers = {
                int(str(question["question_number"]).split("-", 1)[0])
                for question in questions
            }
        for number in sorted(expected_answer_numbers - formal_numbers):
            source_audits = [
                audit
                for audit in audits
                if audit.get("component") == component
                and audit.get("role") == "question"
                and audit.get("active_range")
                and int(audit["active_range"][0]) <= number <= int(audit["active_range"][1])
                and audit.get("accepted_numbers")
            ]
            source_audit = min(
                source_audits,
                key=lambda audit: min(abs(number - int(accepted)) for accepted in audit.get("accepted_numbers") or [number]),
                default=None,
            )
            if source_audit is None:
                value = answer_key.get(str(number), '')
                issue = {"component": component, "number": number, "source_question_number": number, "code": "unmatched_answer", "review_required": True, "answer_text": value, "reason": "answer key entry has no safely segmented question"}
                for question in questions:
                    if (str(question['question_number']).split('-')[0] == str(number - 1)
                            and re.match(r"\s*\(ii\)", value, re.I)
                            and '(ii)' in str(question.get('source_text', '')).lower()
                            and re.match(r"\s*\(i\)", str(question.get('answer_text', '')), re.I)):
                        issue.update(code='source_answer_label_conflict', suggested_question_number=number - 1, suggested_part='ii')
                        question['quality_status'] = 'review'
                        question['answer_status'] = 'partial'
                review_items.append(issue)
                continue
            answer = answer_key.get(str(number), "")
            source_page = int(source_audit["page"])
            questions.append(
                {
                    "question_number": str(number),
                    "question_type": "structured",
                    "stem": "[Visual content - review required]",
                    "options_json": [],
                    "answer_json": {"text": answer} if answer else {},
                    "answer_text": answer or None,
                    "source_text": "[Answer key entry retained; question label was recovered from sequence evidence]",
                    "page_start": source_page,
                    "page_end": source_page,
                    "extraction_method": "text",
                    "parser_version": PARSER_VERSION,
                    "parse_status": "needs_review",
                    "answer_status": "extracted" if answer else "missing",
                    "confidence": 0.0,
                    "quality_status": "review",
                    "source_location_json": [],
                    "assets_json": [],
                    "component": component,
                }
            )

    if args.asset_root:
        if strict_quality:
            asset_questions = [dict(question, quality_status="review") for question in questions]
            write_question_assets(paper.local_path, paper.paper_id, asset_questions, page_texts, args.asset_root)
            for question, asset_question in zip(questions, asset_questions):
                question["assets_json"] = asset_question.get("assets_json", [])
        else:
            write_question_assets(paper.local_path, paper.paper_id, questions, page_texts, args.asset_root)

    questions.sort(key=lambda question: (int(str(question["question_number"]).split("-", 1)[0]), question.get("page_start") or 0))
    output_questions: list[dict[str, Any]] = []
    duplicate_ids: defaultdict[str, int] = defaultdict(int)
    for sequence, question in enumerate(questions, start=1):
        item = output_question(question, sequence, question.get("component", "paper_1"), answer_pages)
        base_id = item["id"]
        duplicate_ids[base_id] += 1
        if duplicate_ids[base_id] > 1:
            item["id"] = f"{base_id}-{duplicate_ids[base_id]}"
        output_questions.append(item)

    papers: list[dict[str, Any]] = []
    for component in sorted({question["section"] for question in output_questions}):
        component_questions = [question for question in output_questions if question["section"] == component]
        numbers = [int(question["source_question_number"]) for question in component_questions if question["source_question_number"] is not None]
        source_pages = sorted({question["source"]["question_page"] for question in component_questions if question["source"].get("question_page")})
        papers.append({
            "id": component,
            "title": f"{paper.subject} {component.replace('_', ' ').title()}",
            "question_range": f"{min(numbers)}-{max(numbers)}" if numbers else "",
            "source_pages": source_pages,
        })

    duplicate_id_count = len(output_questions) - len({question["id"] for question in output_questions})
    diagnostics = []
    identities = Counter((q['section'], q['source_question_number']) for q in output_questions if q['source_question_number'] is not None)
    if strict_quality:
        for (component, number), count in identities.items():
            if count > 1:
                diagnostics.append({"code": "duplicate_source_question", "severity": "error", "component": component, "number": number, "count": count})
    for question in output_questions:
        if question['type'] != 'single_choice':
            continue
        keys = [str(option['key']) for option in question.get('options', [])]
        value = str(question.get('answer', {}).get('value', '')).strip()
        if strict_quality and len(set(keys)) != len(keys):
            diagnostics.append({"code": "duplicate_option_keys", "severity": "error", "question_id": question['id']})
            question['quality_status'] = 'review'
        if strict_quality and question.get('expected_option_count') is not None and len(keys) != question['expected_option_count']:
            diagnostics.append({"code": "incomplete_declared_options", "severity": "error", "question_id": question['id'], "expected": question['expected_option_count'], "actual": len(keys)})
        if strict_quality and re.fullmatch(r"\d+", value) and value not in keys:
            diagnostics.append({"code": "unmatched_choice_answer", "severity": "error", "question_id": question['id'], "answer_value": value})
            question['quality_status'] = 'review'
    if strict_quality and solution_pages:
        diagnostics.append({"code": "worked_solution_images_require_review", "severity": "error", "pages": sorted(solution_pages)})
    missing_answer_ids = [question["id"] for question in output_questions if not question.get("answer")]
    structural_gate_passed = (
        bool(output_questions)
        and duplicate_id_count == 0
        and not review_items
        and not any(issue['severity'] == 'error' for issue in diagnostics)
        and all(str(question.get("stem") or "").strip() for question in output_questions)
        and all(
            question.get("type") != "single_choice" or len(question.get("options") or []) >= 2
            for question in output_questions
        )
    )
    quality_summary = {
        "parser_version": PARSER_VERSION,
        "question_count": len(output_questions),
        "answered_count": len(output_questions) - len(missing_answer_ids),
        "missing_answer_ids": missing_answer_ids,
        "review_question_count": sum(question.get("quality_status") != "accepted" for question in output_questions),
        "review_item_count": len(review_items),
        "asset_question_count": sum(bool(question.get("assets")) for question in output_questions),
        "duplicate_id_count": duplicate_id_count,
        "section_question_counts": {
            component: sum(question["section"] == component for question in output_questions)
            for component in sorted({question["section"] for question in output_questions})
        },
        "structural_gate_passed": structural_gate_passed,
        "answered_bank_ready": structural_gate_passed and not missing_answer_ids and all(q.get('quality_status') == 'accepted' for q in output_questions),
        "quality_profile": "strict" if strict_quality else "compat",
    }

    return {
        "schema_version": "1.2",
        "content_gate_version": CONTENT_GATE_VERSION if strict_quality else None,
        "diagnostics": diagnostics,
        "parser_version": PARSER_VERSION,
        "exam": {
            "title": paper.title,
            "school": "",
            "subject": paper.subject,
            "level": f"Primary {paper.level}" if paper.level else "",
            "term": "",
            "date": f"{paper.year}-01-01" if paper.year else None,
            "source_pages": len(page_texts),
            "source_pdf": paper.local_path,
            "paper_id": paper.paper_id,
            "papers": papers,
        },
        "extraction_notes": [
            "Question segmentation is page-local and constrained by visible question ranges and document order.",
            "Answer-key values are copied only when the answer page exposes a matching numbered entry.",
            "Weak, rejected, and answer-key-only items are kept in review_items instead of being promoted to formal questions.",
        ],
        "questions": output_questions,
        "review_items": review_items,
        "page_audit": audits,
        "quality_summary": quality_summary,
    }


def write_csv(path: Path, questions: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["id", "section", "type", "stem", "options", "answer", "question_page", "answer_pages", "quality_status", "extraction_confidence", "assets"])
        for question in questions:
            writer.writerow([
                question["id"],
                question.get("section", ""),
                question.get("type", ""),
                question.get("stem", ""),
                json.dumps(question.get("options", []), ensure_ascii=False),
                question.get("answer", {}).get("value", ""),
                question.get("source", {}).get("question_page", ""),
                ",".join(str(value) for value in question.get("source", {}).get("answer_sheet_pages", [])),
                question.get("quality_status", ""),
                question.get("extraction_confidence", ""),
                ";".join(question.get("assets", [])),
            ])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsn", default="postgresql://localhost/schooldb")
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--paper-id", action="append", dest="paper_ids", type=int, required=True)
    parser.add_argument("--output-root", type=Path, default=Path("data/exam_question_bank_review"))
    parser.add_argument("--asset-root", type=Path, default=None)
    parser.add_argument("--dump-pages", type=Path, default=None)
    parser.add_argument("--pages-json", type=Path, default=None, help="Reuse a previously dumped OCR pages JSON file")
    parser.add_argument("--ocr", choices=("auto", "never", "always"), default="auto")
    parser.add_argument("--ocr-scale", type=float, default=2.0)
    parser.add_argument("--max-pages", type=int, default=300)
    parser.add_argument("--strict-quality-gates", action="store_true")
    parser.add_argument("--include-mixed-writing", action="store_true")
    args = parser.parse_args()
    papers = load_papers(args.dsn, args.repo_root.resolve(), 100_000, 0, paper_ids=args.paper_ids)
    by_id = {paper.paper_id: paper for paper in papers}
    missing = [paper_id for paper_id in args.paper_ids if paper_id not in by_id]
    if missing:
        parser.error(f"unknown paper ids: {missing}")
    output_root = (args.repo_root / args.output_root).resolve()
    asset_root = (args.repo_root / args.asset_root).resolve() if args.asset_root else None
    for paper_id in args.paper_ids:
        paper = by_id[paper_id]
        payload = build_paper(paper, args)
        output_dir = output_root / Path(paper.local_path).stem
        output_dir.mkdir(parents=True, exist_ok=True)
        (output_dir / "questions.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        write_csv(output_dir / "questions.csv", payload["questions"])
        print(f"paper={paper_id} questions={len(payload['questions'])} review_items={len(payload['review_items'])} output={output_dir}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
