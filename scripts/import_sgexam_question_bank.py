#!/usr/bin/env python3
"""Extract SGExam questions using FileNest-style text-first parsing with PaddleOCR fallback.

Run this script with FileNest's managed PaddleOCR Python environment. It writes CSV rows
for question_bank_import_stage to stdout and progress messages to stderr.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
import sys
import uuid
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

import numpy as np
import pypdfium2 as pdfium


PARSER_VERSION = "sgexam-filnest-layout-paddleocr-v5"
MINIMUM_TEXT_CHARACTERS = 24
MAX_SOURCE_TEXT_CHARACTERS = 50_000
URL_RE = re.compile(r"(?i)(?:https?://\S+|www\.sgexam\.com\S*|sgexam\.com\S*)")
QUESTION_RE = re.compile(
    r"^\s*(?:(?:question|q)\s*)?(\d{1,3})\s*(?:[.)、．。:]|\s+-\s+)\s*(.*\S)?\s*$",
    re.IGNORECASE,
)
OPTION_RE = re.compile(
    r"^\s*\(?([A-Da-d]|[0-4])\)?(?:\s*[.)、:：�])?\s+(.+\S)\s*$"
)
ANSWER_RE = re.compile(
    r"^\s*(?:ans(?:wer)?|final\s+answer|correct\s+answer)\s*[:：]\s*(.*\S)?\s*$",
    re.IGNORECASE,
)
PAGE_RE = re.compile(r"^\s*\[Page\s+(\d+)\]\s*$", re.IGNORECASE)
ANSWER_KEY_LINE_RE = re.compile(r"^\s*(?:q\s*)?(\d{1,3})\s*[.)]?\s*(.*\S)?\s*$", re.IGNORECASE)


@dataclass
class Paper:
    paper_id: int
    title: str
    level: str
    subject: str
    year: int
    local_path: str


@dataclass
class PageText:
    number: int
    text: str
    method: str
    confidence: float
    blocks: list["LayoutBlock"] = field(default_factory=list)
    render_scale: float = 1.0
    render_size: tuple[int, int] | None = None


@dataclass
class LayoutBlock:
    """One OCR text block with its source position on the rendered page."""

    text: str
    box: list[float] | None
    confidence: float | None


@dataclass
class Line:
    text: str
    page: int
    method: str
    confidence: float
    box: list[float] | None = None


@dataclass
class QuestionBlock:
    number: str
    lines: list[Line]


class PaddleOCRFallback:
    """Persistent PaddleOCR worker matching FileNest's local provider settings."""

    def __init__(self, scale: float) -> None:
        self.scale = scale
        self.pipeline: Any | None = None

    def _ensure_pipeline(self) -> Any:
        if self.pipeline is None:
            from paddleocr import PaddleOCR

            self.pipeline = PaddleOCR(
                lang="ch",
                device="cpu",
                use_doc_orientation_classify=False,
                use_doc_unwarping=False,
                use_textline_orientation=False,
            )
        return self.pipeline

    def recognize(
        self, page: Any
    ) -> tuple[str, float | None, list[LayoutBlock], tuple[int, int]]:
        rendered = page.render(scale=self.scale, rev_byteorder=True).to_pil()
        image = np.asarray(rendered)
        observations: list[dict[str, Any]] = []
        for result in self._ensure_pipeline().predict(image):
            payload = getattr(result, "json", result)
            if callable(payload):
                payload = payload()
            observations.extend(self._collect_observations(payload))

        observations = self._reading_order(observations)
        blocks = [
            LayoutBlock(
                text=clean_line(str(item["text"])),
                box=item.get("box"),
                confidence=item.get("confidence"),
            )
            for item in observations
        ]
        blocks = [block for block in blocks if block.text]
        texts = [block.text for block in blocks]
        scores = [
            float(item["confidence"])
            for item in observations
            if item.get("confidence") is not None
        ]
        confidence = sum(scores) / len(scores) if scores else None
        return "\n".join(texts), confidence, blocks, rendered.size

    @classmethod
    def _collect_observations(cls, value: Any) -> list[dict[str, Any]]:
        if isinstance(value, dict):
            texts = value.get("rec_texts")
            if isinstance(texts, list):
                scores = value.get("rec_scores", [])
                boxes = value.get("rec_boxes", [])
                result: list[dict[str, Any]] = []
                for index, text in enumerate(texts):
                    text = clean_line(str(text))
                    if not text:
                        continue
                    score = scores[index] if index < len(scores) else None
                    box = boxes[index] if index < len(boxes) else None
                    try:
                        score = float(score) if score is not None else None
                    except (TypeError, ValueError):
                        score = None
                    box = cls._normalize_box(box)
                    result.append({"text": text, "confidence": score, "box": box})
                return result
            result = []
            for nested in value.values():
                result.extend(cls._collect_observations(nested))
            return result
        if isinstance(value, (list, tuple)):
            result = []
            for nested in value:
                result.extend(cls._collect_observations(nested))
            return result
        return []

    @staticmethod
    def _normalize_box(value: Any) -> list[float] | None:
        if value is None:
            return None
        try:
            values = [float(component) for component in value]
        except (TypeError, ValueError):
            return None
        if len(values) >= 8:
            xs = values[0::2]
            ys = values[1::2]
            return [min(xs), min(ys), max(xs), max(ys)]
        if len(values) >= 4:
            x1, y1, x2, y2 = values[:4]
            return [min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2)]
        return None

    @classmethod
    def _reading_order(cls, observations: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Group OCR boxes into visual lines before sorting left-to-right.

        PaddleOCR's result order is not a document reading order for scanned
        worksheets. Grouping by vertical overlap prevents labels from being
        interleaved with an adjacent option or answer column.
        """
        positioned = [item for item in observations if item.get("box")]
        unpositioned = [item for item in observations if not item.get("box")]
        if not positioned:
            return observations
        heights = [
            max(1.0, float(item["box"][3]) - float(item["box"][1]))
            for item in positioned
        ]
        median_height = sorted(heights)[len(heights) // 2]
        tolerance = max(6.0, median_height * 0.55)
        positioned.sort(key=cls._observation_sort_key)
        rows: list[list[dict[str, Any]]] = []
        row_centres: list[float] = []
        for item in positioned:
            box = item["box"]
            centre_y = (float(box[1]) + float(box[3])) / 2
            row_index = next(
                (index for index, row_centre in enumerate(row_centres)
                 if abs(centre_y - row_centre) <= tolerance),
                None,
            )
            if row_index is None:
                rows.append([item])
                row_centres.append(centre_y)
            else:
                rows[row_index].append(item)
                row_centres[row_index] = sum(
                    (float(entry["box"][1]) + float(entry["box"][3])) / 2
                    for entry in rows[row_index]
                ) / len(rows[row_index])
        ordered: list[dict[str, Any]] = []
        for row in sorted(zip(row_centres, rows), key=lambda value: value[0]):
            ordered.extend(
                sorted(row[1], key=lambda item: (float(item["box"][0]), float(item["box"][1])))
            )
        ordered.extend(unpositioned)
        return ordered

    @staticmethod
    def _observation_sort_key(item: dict[str, Any]) -> tuple[float, float]:
        box = item.get("box")
        if not isinstance(box, list) or len(box) < 4:
            return (float("inf"), float("inf"))
        return ((float(box[1]) + float(box[3])) / 2, (float(box[0]) + float(box[2])) / 2)


def clean_line(value: str) -> str:
    value = value.replace("\r", "").replace("\u0000", "").replace("\\", "/")
    value = URL_RE.sub("", value)
    return re.sub(r"[ \t]+", " ", value).strip()


def effective_text_length(value: str) -> int:
    value = URL_RE.sub("", value)
    value = re.sub(r"\s+", "", value)
    return len(value)


def native_text_is_usable(value: str) -> bool:
    """Reject broken PDF font maps before they can become question text.

    Some SGExam PDFs contain a non-empty text layer whose glyph mapping is
    corrupted. A character-count threshold alone treats that layer as valid,
    even though the rendered page contains readable Chinese. Replacement
    characters and an excessive proportion of unusual symbols are strong
    signals that the page must go through OCR.
    """
    if effective_text_length(value) < MINIMUM_TEXT_CHARACTERS:
        return False
    if "\ufffd" in value:
        return False

    characters = [character for character in value if not character.isspace()]
    if len(characters) < MINIMUM_TEXT_CHARACTERS:
        return False
    meaningful = 0
    unusual = 0
    for character in characters:
        category = unicodedata.category(character)
        if character.isalnum() or "\u4e00" <= character <= "\u9fff":
            meaningful += 1
        elif category in {"Cc", "Cf", "Cn", "Co", "Cs", "So", "Sk"}:
            unusual += 1
    if meaningful < 8:
        return False
    if meaningful / len(characters) < 0.35:
        return False
    return unusual / len(characters) <= 0.12


def load_papers(
    dsn: str,
    repo_root: Path,
    limit: int,
    offset: int,
    paper_ids: list[int] | None = None,
    only_unindexed: bool = False,
    min_paper_id: int | None = None,
) -> list[Paper]:
    joins = [
        "JOIN practice_paper_files f",
        "  ON f.practice_paper_id = p.id",
        " AND f.download_status = 'complete'",
    ]
    conditions = ["f.local_path IS NOT NULL"]
    if only_unindexed:
        joins.extend([
            "LEFT JOIN question_bank_items indexed_item",
            "  ON indexed_item.practice_paper_id = p.id",
        ])
        conditions.append("indexed_item.id IS NULL")
    if paper_ids:
        safe_ids = ",".join(str(int(paper_id)) for paper_id in paper_ids)
        conditions.append(f"p.id IN ({safe_ids})")
    if min_paper_id is not None:
        conditions.append(f"p.id >= {int(min_paper_id)}")
    query = f"""
        SELECT p.id, p.title, p.primary_level, p.subject,
               COALESCE(p.paper_year, 0), f.local_path
        FROM practice_papers p
        {' '.join(joins)}
        WHERE {' AND '.join(conditions)}
        ORDER BY p.id
        LIMIT {int(limit)} OFFSET {int(offset)}
    """
    result = subprocess.run(
        ["psql", dsn, "-At", "-F", "\t", "-v", "ON_ERROR_STOP=1", "-c", query],
        check=True,
        capture_output=True,
        text=True,
    )
    papers: list[Paper] = []
    for row in csv.reader(result.stdout.splitlines(), delimiter="\t"):
        if len(row) != 6:
            continue
        papers.append(
            Paper(
                paper_id=int(row[0]),
                title=row[1],
                level=row[2],
                subject=row[3],
                year=int(row[4] or 0),
                local_path=str(repo_root / row[5]),
            )
        )
    return papers


def extract_pages(
    paper: Paper,
    ocr: PaddleOCRFallback | None,
    max_pages: int,
    force_ocr: bool = False,
) -> list[PageText]:
    document = pdfium.PdfDocument(paper.local_path)
    page_texts: list[PageText] = []
    for index, page in enumerate(document):
        if index >= max_pages:
            break
        native_text = page.get_textpage().get_text_range() or ""
        native_text = clean_line(native_text).replace("\n", "\n")
        native_usable = native_text_is_usable(native_text)
        if not force_ocr and native_usable:
            page_texts.append(
                PageText(
                    number=index + 1,
                    text=native_text,
                    method="text",
                    confidence=1.0,
                )
            )
            continue
        if ocr is None:
            # Never persist a known-bad font map just because OCR was disabled.
            # The caller can re-run the same paper with FileNest's OCR runtime.
            page_texts.append(
                PageText(number=index + 1, text="", method="text", confidence=0.0)
            )
            continue
        try:
            recognized, confidence, blocks, render_size = ocr.recognize(page)
            page_texts.append(
                PageText(
                    number=index + 1,
                    text=recognized,
                    method="ocr",
                    confidence=confidence if confidence is not None else 0.0,
                    blocks=blocks,
                    render_scale=ocr.scale,
                    render_size=render_size,
                )
            )
        except Exception as error:
            print(
                f"OCR failed paper={paper.paper_id} page={index + 1}: {error}",
                file=sys.stderr,
                flush=True,
            )
            page_texts.append(
                PageText(
                    number=index + 1,
                    text=native_text if native_usable else "",
                    method="text",
                    confidence=0.0,
                )
            )
    return page_texts


def iter_lines(page_texts: Iterable[PageText]) -> list[Line]:
    lines: list[Line] = []
    for page in page_texts:
        if page.blocks:
            page_lines = page.blocks
        else:
            page_lines = [
                LayoutBlock(text=raw_line, box=None, confidence=page.confidence)
                for raw_line in page.text.splitlines()
            ]
        for block in page_lines:
            text = clean_line(block.text)
            if not text or URL_RE.fullmatch(text):
                continue
            lines.append(
                Line(
                    text=text,
                    page=page.number,
                    method=page.method,
                    confidence=block.confidence if block.confidence is not None else page.confidence,
                    box=block.box,
                )
            )
    return lines


def is_question_start(text: str) -> re.Match[str] | None:
    if re.match(r"^\s*\d{1,3}\.\d+\b", text) or re.match(r"^\s*\d{1,3}\s*[-–—]\s*", text):
        return None
    match = QUESTION_RE.match(text)
    if match and match.group(1) != "0":
        remainder = (match.group(2) or "").strip()
        if remainder and re.match(r"^[\-–—+×÷=]", remainder):
            return None
        return match
    # OCR sometimes drops the punctuation after the question number. Restrict
    # this fallback to a short number followed by a word-like token.
    fallback = re.match(r"^\s*(\d{1,2})\s+([A-Za-z\u4e00-\u9fff].*)$", text)
    return fallback if fallback and fallback.group(1) != "0" and int(fallback.group(1)) <= 50 else None


def split_question_blocks(lines: list[Line]) -> list[QuestionBlock]:
    blocks: list[QuestionBlock] = []
    current: QuestionBlock | None = None
    skip_bare_numbered_options = False
    for line in lines:
        if re.match(r"^[（(][一二三四五六七八九十\d]+[）)]", line.text):
            if current is not None:
                blocks.append(current)
                current = None
            skip_bare_numbered_options = bool(
                re.search(r"看图选句子|kàn tú xuǎn jù zi", line.text, re.IGNORECASE)
            )
            continue
        match = is_question_start(line.text)
        if skip_bare_numbered_options:
            if not re.match(r"^\s*Q\s*\d{1,3}\b", line.text, re.IGNORECASE):
                continue
            skip_bare_numbered_options = False
        if match:
            if current is not None:
                blocks.append(current)
            current = QuestionBlock(number=match.group(1), lines=[])
            remainder = (match.group(2) or "").strip()
            if remainder:
                current.lines.append(
                    Line(remainder, line.page, line.method, line.confidence, line.box)
                )
            continue
        if current is not None:
            current.lines.append(line)
    if current is not None:
        blocks.append(current)
    return blocks


def collapse_text(lines: Iterable[str]) -> str:
    result: list[str] = []
    for raw in lines:
        text = clean_line(raw)
        if not text:
            continue
        if result and result[-1].endswith("-") and text[:1].islower():
            result[-1] = result[-1][:-1] + text
        else:
            result.append(text)
    return "\n".join(result).strip()


def is_placeholder_answer(value: str) -> bool:
    """Reject blank answer lines exported as underscores or writing guides."""
    if not value:
        return True
    if "_" in value:
        significant = re.sub(r"[_\s()\[\]{}.,:;，。！？：；/\\-]", "", value)
        if not re.search(r"\d|[\u4e00-\u9fff]|[$€£]", significant) and significant.lower().strip("ab") == "":
            return True
    return False


def is_document_chrome_line(value: str) -> bool:
    normalized = value.strip()
    return bool(
        re.match(r"^(?:page\s+\d+\s+of\s+\d+|pg\s*\d+)$", normalized, re.IGNORECASE)
        or re.match(r"^P[0-9IL]\s*/\s*[A-Z]+\s*/", normalized, re.IGNORECASE)
        or re.match(r"^(?:school|level|subject|term)\s*:", normalized, re.IGNORECASE)
    )


def question_stem_is_too_weak(stem: str, option_values: list[dict[str, str]]) -> bool:
    if stem.strip() == "(Stem pending review)":
        return True
    if option_values:
        return False
    if re.fullmatch(r"[\s\d.,:;!?()（）\[\]【】_\-–—]+", stem):
        return True
    meaningful = [character for character in stem if character.isalnum() or "\u4e00" <= character <= "\u9fff"]
    return not any("\u4e00" <= character <= "\u9fff" for character in meaningful) and len(meaningful) <= 2


def union_bbox(boxes: Iterable[list[float] | None]) -> list[float] | None:
    valid = [box for box in boxes if isinstance(box, list) and len(box) >= 4]
    if not valid:
        return None
    return [
        min(float(box[0]) for box in valid),
        min(float(box[1]) for box in valid),
        max(float(box[2]) for box in valid),
        max(float(box[3]) for box in valid),
    ]


def source_locations(lines: Iterable[Line]) -> list[dict[str, Any]]:
    by_page: defaultdict[int, list[list[float] | None]] = defaultdict(list)
    for line in lines:
        by_page[line.page].append(line.box)
    return [
        {"page": page, "bbox": union_bbox(boxes)}
        for page, boxes in sorted(by_page.items())
    ]


def is_visual_hint(value: str) -> bool:
    return bool(
        re.search(
            r"(?i)(?:看图|图中|图形|图片|图表|示意图|方格|below|figure|diagram|graph|"
            r"picture|shape|symbol|scale|rectangle|square|perimeter|area)",
            value,
        )
    )


def is_stray_ocr_line(value: str, all_stem_lines: Iterable[str]) -> bool:
    """Drop isolated tone marks/neighbor-column fragments from a CJK stem."""
    combined = " ".join(all_stem_lines)
    if not any("\u4e00" <= character <= "\u9fff" for character in combined):
        return False
    if any("\u4e00" <= character <= "\u9fff" for character in value):
        return False
    if re.search(r"[()（）\[\]【】]", value):
        return False
    compact = re.sub(r"\s+", "", value)
    return len(compact) <= 8 and bool(re.fullmatch(r"[A-Za-z\u00c0-\u024f0-9]+", compact))


def is_answer_key_page(page: PageText) -> bool:
    """Identify appended answer tables even when the PDF has no text label."""
    labels = re.findall(r"\bQ\s*\d{1,3}\b", page.text, re.IGNORECASE)
    return len(labels) >= 5 and bool(
        re.search(r"\b(?:school|level|subject|term)\b", page.text, re.IGNORECASE)
    )


def parse_layout_answer_key(page: PageText) -> dict[str, str]:
    """Parse compact answer tables by OCR coordinates, not line order.

    SGExam answer sheets commonly print Q2..Q10 in one row while the Q1 label
    is missing from OCR. The answer cells still form a complete x-aligned row,
    so position is the reliable key for this layout.
    """
    if not page.blocks:
        return {}
    q_blocks: list[tuple[int, LayoutBlock]] = []
    for block in page.blocks:
        match = re.fullmatch(r"Q\s*(\d{1,3})[.)]?", block.text, re.IGNORECASE)
        if match and block.box:
            q_blocks.append((int(match.group(1)), block))
    if len(q_blocks) < 2:
        return {}

    def centre(box: list[float]) -> tuple[float, float]:
        return ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)

    def answer_value(text: str) -> str | None:
        normalized = clean_line(text)
        if not normalized or re.match(r"^(?:page|pg\d|p\d/|www\.)", normalized, re.IGNORECASE):
            return None
        if re.fullmatch(r"(?:school|level|subject|term)\s*:?(?:\s+.*)?", normalized, re.IGNORECASE):
            return None
        if is_answer_metadata(normalized) or is_placeholder_answer(normalized):
            return None
        if re.fullmatch(r"Q\s*\d{1,3}[.)]?", normalized, re.IGNORECASE):
            return None
        return normalized

    value_blocks = [
        block for block in page.blocks
        if block.box and answer_value(block.text) is not None
    ]
    entries: dict[str, str] = {}

    # One compact row: labels and answer cells share x positions, with the
    # first answer cell often lacking a Q1 label.
    row_groups: list[list[tuple[int, LayoutBlock]]] = []
    for number, block in sorted(q_blocks, key=lambda item: centre(item[1].box or [0, 0, 0, 0])[1]):
        _, y = centre(block.box or [0, 0, 0, 0])
        group = next((group for group in row_groups if abs(y - centre(group[0][1].box or [0, 0, 0, 0])[1]) <= 48), None)
        if group is None:
            row_groups.append([(number, block)])
        else:
            group.append((number, block))
    for group in row_groups:
        if len(group) < 2:
            continue
        label_y_bottom = max(float(item[1].box[3]) for item in group if item[1].box)
        label_centres = [(number, centre(block.box or [0, 0, 0, 0])[0]) for number, block in group]
        cells = []
        for block in value_blocks:
            x, y = centre(block.box or [0, 0, 0, 0])
            # The answer row is immediately below its Q-label row. A wide
            # window accidentally pulled the next table row into the last
            # columns (for example Q19/Q20 could receive Q29/Q30 values).
            if label_y_bottom - 8 <= y <= label_y_bottom + 38:
                cells.append((x, block.text))
        cells.sort(key=lambda item: item[0])
        if len(cells) < len(group):
            # OCR can miss the final one or two answer cells while retaining
            # their Q labels. When the surviving cells are left-aligned with
            # the corresponding labels, preserve the safe prefix instead of
            # shifting the last value onto the preceding question.
            if len(cells) < 2:
                continue
            ordered_labels = sorted(label_centres, key=lambda item: item[1])
            if not all(
                abs(cells[index][0] - ordered_labels[index][1]) <= 28
                for index in range(len(cells))
            ):
                continue
            for (number, _), (_, value) in zip(ordered_labels, cells):
                entries[str(number)] = value
            continue
        if len(cells) >= 10 and max(number for number, _ in group) <= 10:
            for number, (_, value) in enumerate(cells[:10], start=1):
                entries[str(number)] = value
            continue
        used: set[int] = set()
        for number, label_x in label_centres:
            candidate = min(
                (index for index, (cell_x, _) in enumerate(cells) if index not in used),
                key=lambda index: abs(cells[index][0] - label_x),
                default=None,
            )
            if candidate is not None:
                entries[str(number)] = cells[candidate][1]
                used.add(candidate)

    # Inline rows such as Q11) yá and Q26) 8.
    for number, q_block in sorted(q_blocks, key=lambda item: centre(item[1].box or [0, 0, 0, 0])[1]):
        if str(number) in entries or not q_block.box:
            continue
        q_x1, q_y1, q_x2, q_y2 = q_block.box
        candidates: list[tuple[float, str]] = []
        for block in value_blocks:
            if not block.box or block is q_block:
                continue
            x, y = centre(block.box)
            if x > q_x2 and q_y1 - 12 <= y <= q_y2 + 18:
                candidates.append((x, block.text))
        if candidates:
            candidates.sort()
            entries[str(number)] = candidates[0][1]
    return entries


def parse_block(block: QuestionBlock, seen_numbers: defaultdict[str, int]) -> dict[str, Any] | None:
    option_values: list[dict[str, str]] = []
    stem_lines: list[str] = []
    answer_lines: list[str] = []
    active_option: dict[str, str] | None = None
    answer_started = False
    discard_rest = False
    example_started = False
    for line in block.lines:
        if is_document_chrome_line(line.text):
            continue
        if re.match(r"^(?:example|例)\s*[.．、:：]", line.text, re.IGNORECASE):
            example_started = True
            active_option = None
            continue
        section_marker = re.match(r"^[（(][一二三四五六七八九十\d]+[）)]", line.text)
        numeric_option = re.match(r"^\s*\(?[0-4]\)?\s+\S", line.text)
        if section_marker and not numeric_option:
            # Section headings and the following worked example belong to the
            # worksheet instructions, not to the preceding numbered question.
            example_started = True
            active_option = None
            continue
        if example_started:
            continue
        answer_match = ANSWER_RE.match(line.text)
        if answer_match:
            answer_started = True
            remainder = (answer_match.group(1) or "").strip()
            if remainder:
                answer_lines.append(remainder)
            continue
        if answer_started:
            if re.match(r"^P\d\b", line.text, re.IGNORECASE) or re.fullmatch(r"\d{1,3}", line.text):
                discard_rest = True
                continue
            if re.match(r"^(?:answer key|subject:|paper:|grade:)", line.text, re.IGNORECASE):
                discard_rest = True
                continue
            if discard_rest:
                continue
            answer_lines.append(line.text)
            continue
        option_match = OPTION_RE.match(line.text.replace("{", "("))
        if option_match:
            option_key = option_match.group(1).upper()
            if option_key == "0":
                option_key = "D"
            active_option = {"key": option_key, "text": option_match.group(2) or ""}
            option_values.append(active_option)
            continue
        if active_option is not None and not line.text.startswith("("):
            active_option["text"] = f"{active_option['text']} {line.text}".strip()
        else:
            stem_lines.append(line.text)

    numeric_options = [item for item in option_values if item["key"] in {"1", "2", "3", "4"}]
    if len(numeric_options) >= 2:
        statement_lines = [
            f"{item['key']}. {item['text']}"
            for item in option_values
            if item["key"] not in {"1", "2", "3", "4"}
        ]
        stem_lines.extend(statement_lines)
        option_values = numeric_options
    stem_lines = [line for line in stem_lines if not is_stray_ocr_line(line, stem_lines)]
    stem = collapse_text(stem_lines)
    answer_text = collapse_text(answer_lines)
    if is_placeholder_answer(answer_text) or is_answer_metadata(answer_text):
        answer_text = ""
    kept_lines = [line for line in block.lines if not is_stray_ocr_line(line.text, stem_lines)]
    locations = source_locations(kept_lines)
    if not stem and not option_values and not any(location.get("bbox") for location in locations):
        return None
    if is_likely_instruction(stem):
        return None
    extraction_method = "ocr" if any(line.method == "ocr" for line in block.lines) else "text"
    meaningful_stem = [
        character
        for character in stem
        if character.isalnum() or "\u4e00" <= character <= "\u9fff"
    ]
    visual_question = (
        is_visual_hint(stem)
        or (extraction_method == "ocr" and not any("\u4e00" <= character <= "\u9fff" for character in stem) and len(meaningful_stem) <= 24)
        or (len(stem.strip()) <= 2 and not option_values)
        or (not stem and not option_values)
    )
    if not stem:
        stem = "[Visual content - review required]"
    seen_numbers[block.number] += 1
    question_number = block.number
    if seen_numbers[block.number] > 1:
        question_number = f"{block.number}-{seen_numbers[block.number]}"
    source_lines = [f"[Page {line.page}] {line.text}" for line in kept_lines]
    source_text = collapse_text(source_lines)[:MAX_SOURCE_TEXT_CHARACTERS]
    page_numbers = [line.page for line in block.lines]
    confidence_values = [line.confidence for line in block.lines if line.confidence > 0]
    confidence = sum(confidence_values) / len(confidence_values) if confidence_values else 0.0
    question_type = "mcq" if len(option_values) >= 2 else "short_answer"
    if question_type != "mcq" and any(re.match(r"^\(?[a-z]\)[.、:]?", line, re.I) for line in stem_lines):
        question_type = "structured"
    if visual_question and question_type != "mcq":
        question_type = "structured"
    parse_status = "parsed" if len(stem) >= 12 or len(option_values) >= 2 else "needs_review"
    answer_status = "extracted" if answer_text else "missing"
    if answer_text and confidence < 0.75:
        answer_status = "needs_review"
    quality_status = "accepted"
    if "\ufffd" in stem or "\ufffd" in source_text:
        quality_status = "rejected"
    elif len(stem) > 700 or re.search(
        r"(?i)(worked solutions|suggested answers|acceptable answers|answer key|"
        r"marking scheme|end of paper|do not write|hpps|hpp[0-9])",
        f"{stem}\n{source_text}",
    ):
        quality_status = "rejected"
    elif question_stem_is_too_weak(stem, option_values):
        quality_status = "rejected"
    elif extraction_method == "ocr" and confidence < 0.75:
        quality_status = "review"
    if visual_question and quality_status == "accepted":
        quality_status = "review"
    return {
        "question_number": question_number,
        "question_type": question_type,
        "stem": stem or "(Stem pending review)",
        "options_json": option_values,
        "answer_json": {"text": answer_text} if answer_text else {},
        "answer_text": answer_text or None,
        "source_text": source_text,
        "page_start": min(page_numbers) if page_numbers else None,
        "page_end": max(page_numbers) if page_numbers else None,
        "extraction_method": extraction_method,
        "parser_version": PARSER_VERSION,
        "parse_status": parse_status,
        "answer_status": answer_status,
        "confidence": round(confidence, 4),
        "quality_status": quality_status,
        "source_location_json": locations,
        "assets_json": [
            {"type": "question_source", "page": location["page"], "bbox": location["bbox"]}
            for location in locations
            if location.get("bbox")
        ],
    }


def is_likely_instruction(stem: str) -> bool:
    normalized = re.sub(r"\s+", " ", stem).strip().lower()
    if re.search(
        r"(?:total time|booklet|parent.?s signature|optical answer|marks for|"
        r"follow all instructions|answer all questions|do not (?:open|turn over)|"
        r"this booklet consists|^questions\s*\d*\s*marks|^school\s*:|^level\s*:|"
        r"^subject\s*:|^term\s*:)",
        normalized,
    ):
        return True
    prefixes = (
        "do not ",
        "follow ",
        "answer all ",
        "answer ",
        "answer sheet",
        "shade ",
        "this booklet ",
        "write your ",
        "fill in ",
        "turn over ",
        "use a pencil",
        "total time ",
        "class:",
        "name:",
        "date:",
        "instructions",
        "august ",
        "september ",
        "october ",
        "november ",
        "december ",
        "january ",
        "february ",
        "march ",
        "april ",
        "may ",
        "june ",
        "july ",
    )
    return normalized.startswith(prefixes)


def is_answer_metadata(value: str) -> bool:
    normalized = re.sub(r"\s+", " ", value).strip().lower()
    return bool(
        re.search(
            r"(?:primary\s+[1-6]|school\b|level\b|subject\b|term\b|"
            r"instructions|booklet|total time|(?:q\s*\d{1,3}\s*){2,})",
            normalized,
        )
    )


def parse_answer_key(page_texts: Iterable[PageText]) -> dict[str, str]:
    entries: dict[str, str] = {}
    for page in page_texts:
        if not (
            re.search(r"\banswer\s+key\b", page.text, re.IGNORECASE)
            or is_answer_key_page(page)
        ):
            continue
        layout_entries = parse_layout_answer_key(page)
        if layout_entries:
            entries.update(layout_entries)
            continue
        lines = [clean_line(raw_line) for raw_line in page.text.splitlines()]
        lines = [line for line in lines if line]
        label_pattern = re.compile(r"^\s*Q\s*(\d{1,3})\s*[.)]?\s*(.*\S)?\s*$", re.IGNORECASE)

        def answer_value(line: str) -> str | None:
            if not line or re.match(r"^(?:page|pg\d|p\d/|www\.)", line, re.IGNORECASE):
                return None
            if re.fullmatch(r"(?:school|level|subject|term)\s*:?(?:\s+.*)?", line, re.IGNORECASE):
                return None
            if re.fullmatch(r"(?:primary|chinese|henry park school)", line, re.IGNORECASE):
                return None
            if is_placeholder_answer(line):
                return None
            return line

        # The first ten answers on SGExam's compact table are printed below a
        # horizontal row of Q1..Q10 labels. Parse that row as a column group.
        first_run_start: int | None = None
        first_run_end: int | None = None
        for index, line in enumerate(lines):
            match = label_pattern.fullmatch(line)
            if not match or match.group(2):
                continue
            number = int(match.group(1))
            if number != 1:
                continue
            run_end = index
            expected = 1
            while run_end < len(lines):
                run_match = label_pattern.fullmatch(lines[run_end])
                if not run_match or run_match.group(2) or int(run_match.group(1)) != expected:
                    break
                expected += 1
                run_end += 1
            if expected >= 6:
                first_run_start, first_run_end = index, run_end
                break

        if first_run_start is None or first_run_end is None:
            first_run_end = 0
            pending: list[str] = []
            pointer = 1
        else:
            run_length = first_run_end - first_run_start
            value_index = first_run_end
            values: list[str] = []
            while value_index < len(lines):
                if label_pattern.fullmatch(lines[value_index]):
                    break
                value = answer_value(lines[value_index])
                if value:
                    values.append(value)
                value_index += 1
            for offset, value in enumerate(values[:run_length], start=1):
                entries[str(offset)] = value
            pending = values[run_length:]
            first_run_end = value_index
            pointer = run_length + 1

        index = first_run_end
        while index < len(lines):
            line = lines[index]
            label_match = label_pattern.fullmatch(line)
            if label_match:
                number = int(label_match.group(1))
                if number == 0:
                    index += 1
                    continue
                inline_value = answer_value(label_match.group(2) or "")
                if inline_value:
                    pending.append(inline_value)
                while pending and pointer <= number:
                    entries[str(pointer)] = pending.pop(0)
                    pointer += 1
                if pointer > number:
                    pointer = number + 1
                index += 1
                continue
            value = answer_value(line)
            if value:
                pending.append(value)
            index += 1
    return entries


def normalize_pinyin_for_match(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value)
    return re.sub(r"[^a-z0-9]", "", decomposed.lower())


def answer_value_from_stem(question: dict[str, Any], answer: str) -> str:
    """Restore tone marks when the answer key OCR drops them."""
    answer_normalized = normalize_pinyin_for_match(answer)
    if not answer_normalized or not re.search(r"[a-zA-Z\u00c0-\u024f]", answer):
        return answer
    tokens = re.findall(r"[A-Za-z\u00c0-\u024f]+", question.get("stem", ""))
    matches: list[str] = []
    for start in range(len(tokens)):
        for end in range(start + 1, min(len(tokens), start + 5) + 1):
            candidate = " ".join(tokens[start:end])
            if normalize_pinyin_for_match(candidate) == answer_normalized:
                matches.append(candidate)
    if not matches:
        return answer
    return max(
        matches,
        key=lambda candidate: sum(ord(character) > 127 for character in candidate),
    )


def apply_answer_key(
    questions: list[dict[str, Any]],
    answer_key: dict[str, str],
) -> list[dict[str, Any]]:
    for question in questions:
        answer = answer_key.get(question["question_number"].split("-", 1)[0])
        if answer:
            answer = answer_value_from_stem(question, answer)
            question["answer_json"] = {"text": answer}
            question["answer_text"] = answer
            question["answer_status"] = "extracted"
    return questions


def add_missing_answer_key_questions(
    questions: list[dict[str, Any]],
    answer_key: dict[str, str],
) -> list[dict[str, Any]]:
    """Keep answer-sheet entries whose visual question page was not segmented."""
    existing = {question["question_number"].split("-", 1)[0] for question in questions}
    for number, answer in answer_key.items():
        if number in existing or not number.isdigit():
            continue
        questions.append(
            {
                "question_number": number,
                "question_type": "structured",
                "stem": "[Visual content - question page requires review]",
                "options_json": [],
                "answer_json": {"text": answer},
                "answer_text": answer,
                "source_text": "[Answer key entry retained; question content was not safely segmented]",
                "source_location_json": [],
                "assets_json": [],
                "page_start": None,
                "page_end": None,
                "extraction_method": "ocr",
                "parser_version": PARSER_VERSION,
                "parse_status": "needs_review",
                "answer_status": "extracted",
                "confidence": 0.0,
                "quality_status": "review",
            }
        )
    return sorted(
        questions,
        key=lambda question: (int(question["question_number"].split("-", 1)[0]), question["question_number"]),
    )


def merge_solution_questions(
    questions: list[dict[str, Any]],
    answer_key: dict[str, str],
) -> list[dict[str, Any]]:
    """Collapse worksheet/key/solution duplicates into one item per question."""
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for question in questions:
        canonical_number = question["question_number"].split("-", 1)[0]
        grouped[canonical_number].append(question)

    merged: list[dict[str, Any]] = []
    for number, candidates in grouped.items():
        selected = max(
            candidates,
            key=lambda item: (
                bool(item["answer_text"]),
                len(item["stem"]),
                len(item["source_text"]),
            ),
        )
        selected["question_number"] = number
        keyed_answer = answer_key.get(number)
        if keyed_answer:
            keyed_answer = answer_value_from_stem(selected, keyed_answer)
            selected["answer_json"] = {"text": keyed_answer}
            selected["answer_text"] = keyed_answer
            selected["answer_status"] = "extracted"
        merged.append(selected)
    return merged


def write_question_assets(
    paper_path: str,
    paper_id: int,
    questions: list[dict[str, Any]],
    page_texts: list[PageText],
    asset_root: Path | None,
) -> None:
    """Keep source crops for visual/review questions instead of hallucinating text.

    The crop is deliberately a source reference, not a replacement for the
    question content. A later VLM or human review step can use the exact same
    pixels and the stored source location.
    """
    if asset_root is None:
        return
    page_by_number = {page.number: page for page in page_texts}
    document = pdfium.PdfDocument(paper_path)
    questions_by_position = list(questions)
    for question_index, question in enumerate(questions_by_position):
        locations = question.get("source_location_json") or []
        visual = question.get("question_type") == "structured" or question.get("quality_status") != "accepted"
        if not visual:
            continue
        assets: list[dict[str, Any]] = []
        for location in locations:
            page_number = int(location["page"])
            page_meta = page_by_number.get(page_number)
            if page_meta is None:
                continue
            page_index = page_number - 1
            if page_index >= len(document):
                continue
            page = document[page_index]
            rendered = page.render(scale=max(1.0, page_meta.render_scale or 1.0), rev_byteorder=True).to_pil()
            width, height = rendered.size
            text_box = location.get("bbox")
            if not isinstance(text_box, list) or len(text_box) < 4:
                top, bottom = 0, height
            else:
                next_y: float | None = None
                for next_question in questions_by_position[question_index + 1:]:
                    for next_location in next_question.get("source_location_json") or []:
                        if int(next_location.get("page", 0)) != page_number:
                            continue
                        next_box = next_location.get("bbox")
                        if isinstance(next_box, list) and len(next_box) >= 4:
                            next_y = float(next_box[1])
                            break
                    if next_y is not None:
                        break
                margin = max(24.0, (float(text_box[3]) - float(text_box[1])) * 1.5)
                top = max(0, int(float(text_box[1]) - margin))
                bottom = int(next_y - margin) if next_y is not None else height - max(20, int(height * 0.04))
                bottom = min(height, max(bottom, int(float(text_box[3]) + margin)))
            if bottom - top < 48:
                continue
            safe_number = re.sub(r"[^0-9A-Za-z_-]+", "_", str(question["question_number"]))
            relative_path = Path(str(paper_id)) / f"q-{safe_number}-p-{page_number}.png"
            output_path = asset_root / relative_path
            output_path.parent.mkdir(parents=True, exist_ok=True)
            rendered.crop((0, top, width, bottom)).save(output_path, format="PNG")
            assets.append(
                {
                    "type": "question_crop",
                    "path": str(relative_path),
                    "page": page_number,
                    "bbox": [0, top, width, bottom],
                }
            )
        if assets:
            question["assets_json"] = assets
            continue

        # Text-only PDFs have no OCR boxes or render_size metadata. A full
        # source page is still a valid review asset and is safer than allowing
        # a review question to pass without any visual evidence.
        page_number = question.get("page_start")
        if not isinstance(page_number, int) or page_number < 1 or page_number > len(document):
            continue
        page_meta = page_by_number.get(page_number)
        scale = max(1.0, page_meta.render_scale if page_meta else 1.0)
        rendered = document[page_number - 1].render(scale=scale, rev_byteorder=True).to_pil()
        safe_number = re.sub(r"[^0-9A-Za-z_-]+", "_", str(question["question_number"]))
        relative_path = Path(str(paper_id)) / f"q-{safe_number}-p-{page_number}-full.png"
        output_path = asset_root / relative_path
        output_path.parent.mkdir(parents=True, exist_ok=True)
        rendered.save(output_path, format="PNG")
        question["assets_json"] = [
            {
                "type": "question_page",
                "path": str(relative_path),
                "page": page_number,
                "bbox": [0, 0, rendered.size[0], rendered.size[1]],
            }
        ]


def parse_questions(
    page_texts: list[PageText],
    solution_paper: bool = False,
    paper_path: str | None = None,
    paper_id: int | None = None,
    asset_root: Path | None = None,
) -> list[dict[str, Any]]:
    seen_numbers: defaultdict[str, int] = defaultdict(int)
    questions: list[dict[str, Any]] = []
    answer_key = parse_answer_key(page_texts)
    question_pages = [page for page in page_texts if not is_answer_key_page(page)]
    for block in split_question_blocks(iter_lines(question_pages)):
        question = parse_block(block, seen_numbers)
        if question is not None:
            questions.append(question)
    if solution_paper:
        questions = merge_solution_questions(questions, answer_key)
    else:
        questions = apply_answer_key(questions, answer_key)
        questions = add_missing_answer_key_questions(questions, answer_key)
    if paper_path is not None and paper_id is not None:
        write_question_assets(paper_path, paper_id, questions, page_texts, asset_root)
    return questions


def write_header(output: csv.writer) -> None:
    output.writerow(
        [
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
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsn", default="postgresql://localhost/schooldb")
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--import-id", default=str(uuid.uuid4()))
    parser.add_argument("--limit", type=int, default=100_000)
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument("--paper-id", type=int, action="append", dest="paper_ids")
    parser.add_argument("--only-unindexed", action="store_true")
    parser.add_argument("--min-paper-id", type=int)
    parser.add_argument("--max-pages", type=int, default=200)
    parser.add_argument("--ocr", choices=("auto", "never", "always"), default="auto")
    parser.add_argument("--ocr-scale", type=float, default=2.0)
    parser.add_argument(
        "--asset-dir",
        type=Path,
        default=None,
        help="Write source crops under this directory; omit to skip image crops",
    )
    parser.add_argument(
        "--dump-pages",
        type=Path,
        default=None,
        help="Write OCR page text, blocks, and render metadata as JSON for parser review",
    )
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", args.import_id):
        parser.error("--import-id must be a UUID")

    papers = load_papers(
        args.dsn,
        args.repo_root.resolve(),
        args.limit,
        args.offset,
        paper_ids=args.paper_ids,
        only_unindexed=args.only_unindexed,
        min_paper_id=args.min_paper_id,
    )
    ocr = None if args.ocr == "never" else PaddleOCRFallback(args.ocr_scale)
    output = csv.writer(sys.stdout, lineterminator="\n")
    write_header(output)
    total_questions = 0
    for index, paper in enumerate(papers, start=1):
        if not Path(paper.local_path).is_file():
            print(f"missing PDF paper={paper.paper_id} file={paper.local_path}", file=sys.stderr, flush=True)
            continue
        page_texts = extract_pages(
            paper,
            ocr if args.ocr != "never" else None,
            max(1, args.max_pages),
            force_ocr=args.ocr == "always",
        )
        if args.dump_pages:
            args.dump_pages.parent.mkdir(parents=True, exist_ok=True)
            args.dump_pages.write_text(
                json.dumps(
                    [
                        {
                            "number": page.number,
                            "text": page.text,
                            "method": page.method,
                            "confidence": page.confidence,
                            "blocks": [
                                {
                                    "text": block.text,
                                    "box": block.box,
                                    "confidence": block.confidence,
                                }
                                for block in page.blocks
                            ],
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
        questions = parse_questions(
            page_texts,
            solution_paper=bool(re.search(r"(?i)(answer|solution|marking|suggested)", paper.title)),
            paper_path=paper.local_path,
            paper_id=paper.paper_id,
            asset_root=args.asset_dir.resolve() if args.asset_dir else None,
        )
        # A native-text paper containing any strong artifact is unsafe as a
        # whole: answer pages and embedded solutions often sit beside valid
        # question pages and cannot be safely separated by line parsing alone.
        if any(
            question["extraction_method"] == "text"
            and question["quality_status"] == "rejected"
            for question in questions
        ):
            for question in questions:
                if question["extraction_method"] == "text":
                    question["quality_status"] = "rejected"
        for question in questions:
            output.writerow(
                [
                    args.import_id,
                    paper.paper_id,
                    question["question_number"],
                    question["question_type"],
                    question["stem"],
                    json.dumps(question["options_json"], ensure_ascii=False),
                    json.dumps(question["answer_json"], ensure_ascii=False),
                    question["answer_text"],
                    question["source_text"],
                    json.dumps(question["source_location_json"], ensure_ascii=False),
                    json.dumps(question["assets_json"], ensure_ascii=False),
                    question["page_start"],
                    question["page_end"],
                    question["extraction_method"],
                    question["parser_version"],
                    question["parse_status"],
                    question["answer_status"],
                    question["confidence"],
                    question["quality_status"],
                ]
            )
        total_questions += len(questions)
        if index == 1 or index % 10 == 0:
            print(
                f"processed={index}/{len(papers)} paper={paper.paper_id} questions={len(questions)} total_questions={total_questions}",
                file=sys.stderr,
                flush=True,
            )
    print(f"completed papers={len(papers)} questions={total_questions}", file=sys.stderr, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
