"""Small layout repairs shared by the SGExam review builders.

The helpers intentionally operate on the importer data classes.  They do not
classify questions or answers; callers decide how a recovered page or a
solution-review page should affect their own page-role model.
"""

from __future__ import annotations

import re
from dataclasses import replace
from pathlib import Path
from typing import Iterable

import pypdfium2 as pdfium

from import_sgexam_question_bank import LayoutBlock, PageText, clean_line


BARE_QUESTION_LABEL_RE = re.compile(r"^\s*(\d{1,3})\s*$")
WORD_RE = re.compile(r"[a-z]{3,}|\d{1,3}", re.IGNORECASE)


def prepare_pages(page_texts: Iterable[PageText], pdf_path: str | Path) -> list[PageText]:
    """Recover native PDF layout for pages whose detached labels need it.

    PDF text extraction can emit all question labels before their bodies even
    when their character rectangles describe the correct visual order.  Most
    text-layer pages must retain their legacy text-only representation, so this
    repair is limited to pages with at least two standalone numeric labels.
    Boxes are in the same top-left pixel coordinate system as ``page.render``.
    """
    pages = list(page_texts)
    selected_numbers = {page.number for page in pages if _needs_native_layout(page)}
    if not selected_numbers:
        return pages

    document = pdfium.PdfDocument(str(pdf_path))
    prepared = list(pages)
    for index, page_text in enumerate(pages):
        if page_text.number not in selected_numbers or not 1 <= page_text.number <= len(document):
            continue
        blocks, render_size = _native_layout_blocks(
            document[page_text.number - 1], page_text.render_scale
        )
        if not blocks:
            continue
        prepared[index] = replace(
            page_text,
            text="\n".join(block.text for block in blocks),
            blocks=blocks,
            render_size=render_size,
        )
    document.close()
    return prepared


def detect_solution_copy_pages(pages: Iterable[PageText]) -> set[int]:
    """Return terminal four-up worked-copy pages supported by repeated content.

    A four-up page alone is not enough evidence: ordinary tables and two-column
    worksheets can occupy four regions.  A page must also repeat a meaningful
    amount of text from an earlier page.  Consecutive evidence at a document's
    end identifies a worked-copy appendix, including intervening answer-only
    pages that lack OCR boxes.  The returned numbers are intended for a caller
    to assign the ``solution_review`` role; no answer text is inferred here.
    """
    page_list = list(pages)
    strong: list[int] = []
    for index, page in enumerate(page_list):
        if _has_four_up_geometry(page) and _repeats_earlier_content(page, page_list[:index]):
            strong.append(index)

    detected: set[int] = set()
    for group in _nearby_groups(strong, max_gap=4):
        if len(group) < 3 or group[-1] < len(page_list) - 2:
            continue
        detected.update(page_list[index].number for index in range(group[0], len(page_list)))
    return detected


def _needs_native_layout(page: PageText) -> bool:
    if page.method != "text" or page.blocks:
        return False
    lines = [clean_line(line) for line in page.text.splitlines() if clean_line(line)]
    for start, line in enumerate(lines):
        match = BARE_QUESTION_LABEL_RE.match(line)
        if not match:
            continue
        labels = [int(match.group(1))]
        end = start + 1
        while end < len(lines):
            next_match = BARE_QUESTION_LABEL_RE.match(lines[end])
            if not next_match or int(next_match.group(1)) != labels[-1] + 1:
                break
            labels.append(int(next_match.group(1)))
            end += 1
        if len(labels) < 3:
            continue
        bodies = "\n".join(lines[end:])
        if re.search(
            r"\b(?:what|which|why|how|explain|identify|state|describe|write|give|find|calculate|complete|name)\b",
            bodies,
            re.IGNORECASE,
        ):
            return True
    return False


def _native_layout_blocks(page: object, scale: float) -> tuple[list[LayoutBlock], tuple[int, int]]:
    rendered = page.render(scale=max(1.0, scale or 1.0), rev_byteorder=True).to_pil()
    render_size = rendered.size
    page_width, page_height = page.get_size()
    x_scale = render_size[0] / page_width
    y_scale = render_size[1] / page_height
    text_page = page.get_textpage()
    characters: list[tuple[str, list[float]]] = []
    for char_index in range(text_page.count_chars()):
        value = text_page.get_text_range(char_index, 1)
        if not value or value.isspace() or value in {"\r", "\n"}:
            continue
        left, bottom, right, top = text_page.get_charbox(char_index)
        if right <= left or top <= bottom:
            continue
        characters.append((value, [left * x_scale, (page_height - top) * y_scale,
                                  right * x_scale, (page_height - bottom) * y_scale]))

    blocks = []
    for row in _group_rows(characters):
        block = _row_block(row)
        if block is not None:
            blocks.append(block)
    return blocks, render_size


def _group_rows(characters: list[tuple[str, list[float]]]) -> list[list[tuple[str, list[float]]]]:
    if not characters:
        return []
    heights = sorted(box[3] - box[1] for _, box in characters)
    tolerance = max(3.0, heights[len(heights) // 2] * 0.7)
    rows: list[list[tuple[str, list[float]]]] = []
    centres: list[float] = []
    for character in sorted(characters, key=lambda value: ((value[1][1] + value[1][3]) / 2, value[1][0])):
        centre = (character[1][1] + character[1][3]) / 2
        row_index = next((i for i, existing in enumerate(centres) if abs(centre - existing) <= tolerance), None)
        if row_index is None:
            rows.append([character])
            centres.append(centre)
        else:
            rows[row_index].append(character)
            centres[row_index] = sum((box[1] + box[3]) / 2 for _, box in rows[row_index]) / len(rows[row_index])
    return [row for _, row in sorted(zip(centres, rows), key=lambda value: value[0])]


def _row_block(row: list[tuple[str, list[float]]]) -> LayoutBlock | None:
    ordered = sorted(row, key=lambda value: value[1][0])
    widths = sorted(box[2] - box[0] for _, box in ordered)
    word_gap = max(1.5, widths[len(widths) // 2] * 0.4)
    pieces: list[str] = []
    previous_box: list[float] | None = None
    for value, box in ordered:
        if previous_box and box[0] - previous_box[2] > word_gap:
            pieces.append(" ")
        pieces.append(value)
        previous_box = box
    text = clean_line("".join(pieces))
    if not text:
        return None
    boxes = [box for _, box in ordered]
    return LayoutBlock(
        text=text,
        box=[min(box[0] for box in boxes), min(box[1] for box in boxes),
             max(box[2] for box in boxes), max(box[3] for box in boxes)],
        confidence=1.0,
    )


def _has_four_up_geometry(page: PageText) -> bool:
    if not page.render_size or len(page.blocks) < 20:
        return False
    width, height = page.render_size
    positioned = [block.box for block in page.blocks if block.box and len(block.box) >= 4]
    if len(positioned) < 20:
        return False
    quadrants = [0, 0, 0, 0]
    spanning = 0
    for left, top, right, bottom in positioned:
        centre_x, centre_y = (left + right) / 2, (top + bottom) / 2
        quadrants[(2 if centre_y >= height / 2 else 0) + (1 if centre_x >= width / 2 else 0)] += 1
        spanning += left < width * 0.44 and right > width * 0.56
    return min(quadrants) >= 3 and spanning <= max(2, len(positioned) * 0.05)


def _repeats_earlier_content(page: PageText, earlier_pages: Iterable[PageText]) -> bool:
    page_words = _words(page.text)
    if len(page_words) < 12:
        return False
    for earlier in earlier_pages:
        overlap = len(page_words & _words(earlier.text))
        if overlap >= 12 and overlap / min(len(page_words), len(_words(earlier.text))) >= 0.6:
            return True
    return False


def _words(value: str) -> set[str]:
    return set(WORD_RE.findall(value.lower()))


def _nearby_groups(indices: list[int], max_gap: int) -> list[list[int]]:
    groups: list[list[int]] = []
    for index in indices:
        if groups and index - groups[-1][-1] <= max_gap:
            groups[-1].append(index)
        else:
            groups.append([index])
    return groups
