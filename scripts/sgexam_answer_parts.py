"""Extract labelled multipart answers from SGExam answer-page layout blocks."""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterable, Mapping
from typing import Any


PART_LABEL_RE = re.compile(
    r"^\s*(?:q\s*)?(?P<parent>\d{1,3})(?:\s*\(\s*(?P<paren>[a-z])\s*\)|(?P<plain>[a-z])\)?)(?=\s|$)\s*(?P<value>.*)$",
    re.IGNORECASE,
)
METADATA_RE = re.compile(
    r"^(?:school|level|subject|term|page\s*\d+|www\.|do\s+not\s+accept|do\s+not\s+write)\b",
    re.IGNORECASE,
)
VISUAL_CUE_RE = re.compile(r"\b(?:draw|label|diagram|figure|thick\s+lines?)\b", re.IGNORECASE)


def _field(value: Any, name: str, default: Any = None) -> Any:
    if isinstance(value, Mapping):
        return value.get(name, default)
    return getattr(value, name, default)


def _clean(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _valid_box(value: Any) -> list[float] | None:
    if not isinstance(value, (list, tuple)) or len(value) < 4:
        return None
    try:
        return [float(value[index]) for index in range(4)]
    except (TypeError, ValueError):
        return None


def _union_box(boxes: Iterable[list[float] | None]) -> list[float] | None:
    valid = [box for box in boxes if box is not None]
    if not valid:
        return None
    return [
        min(box[0] for box in valid),
        min(box[1] for box in valid),
        max(box[2] for box in valid),
        max(box[3] for box in valid),
    ]


def _page_blocks(page: Any) -> list[tuple[str, list[float] | None]]:
    """Return reading-order blocks, falling back to native text rows when needed."""
    blocks = _field(page, "blocks", []) or []
    result = [(_clean(_field(block, "text")), _valid_box(_field(block, "box"))) for block in blocks]
    result = [(text, box) for text, box in result if text]
    if result:
        return sorted(result, key=lambda item: ((item[1] or [0, 0, 0, 0])[1], (item[1] or [0, 0, 0, 0])[0]))
    return [(_clean(line), None) for line in str(_field(page, "text", "")).splitlines() if _clean(line)]


def _is_spatial_diagram(blocks: list[tuple[str, list[float] | None]]) -> bool:
    boxes = [box for _, box in blocks if box is not None]
    if len(boxes) < 2:
        return False
    centres = [(box[0] + box[2]) / 2 for box in boxes]
    return max(centres) - min(centres) >= 150


def extract_part_answers(pages: Iterable[Any], answer_page_numbers: Iterable[int]) -> dict[str, list[dict[str, Any]]]:
    """Extract answer parts keyed by parent question number.

    Each part uses the child label only (for example ``a`` for printed ``Q31(a)``)
    because the returned mapping already supplies the parent. Continuation rows stay
    with the active printed cell until the next part label. Document metadata and
    neighbouring "Do Not Accept" cells are excluded.
    """
    wanted_pages = {int(number) for number in answer_page_numbers}
    result: defaultdict[str, list[dict[str, Any]]] = defaultdict(list)
    active: dict[str, Any] | None = None

    def finish_active() -> None:
        nonlocal active
        if active is None:
            return
        value_blocks = active.pop("value_blocks")
        value = "\n".join(text for text, _ in value_blocks).strip()
        active["value"] = value
        active["bbox"] = _union_box(box for _, box in active.pop("all_blocks"))
        active.pop("anchor_box")
        active.pop("neighbour_column_start")
        active["requires_image"] = (
            not value
            or bool(VISUAL_CUE_RE.search(value))
            or _is_spatial_diagram(value_blocks)
        )
        result[active.pop("parent")].append(active)
        active = None

    ordered_pages: list[tuple[int, Any]] = []
    for page in pages:
        page_number = _field(page, "number", _field(page, "page_number"))
        try:
            page_number = int(page_number)
        except (TypeError, ValueError):
            continue
        if page_number not in wanted_pages:
            continue
        ordered_pages.append((page_number, page))
    for page_number, page in sorted(ordered_pages, key=lambda item: item[0]):
        for text, box in _page_blocks(page):
            match = PART_LABEL_RE.match(text)
            if match:
                finish_active()
                parent = match.group("parent")
                label = (match.group("paren") or match.group("plain")).lower()
                remainder = _clean(match.group("value"))
                active = {
                    "parent": parent,
                    "label": label,
                    "page": page_number,
                    "anchor_box": box,
                    "neighbour_column_start": None,
                    "value_blocks": [(remainder, box)] if remainder else [],
                    "all_blocks": [(text, box)],
                }
                continue
            if active is None:
                continue
            if METADATA_RE.match(text):
                anchor_box = active["anchor_box"]
                if box is not None and anchor_box is not None and box[0] >= anchor_box[2] + 80:
                    active["neighbour_column_start"] = box[0] - 20
                continue
            neighbour_column_start = active["neighbour_column_start"]
            if box is not None and neighbour_column_start is not None and box[0] >= neighbour_column_start:
                continue
            active["value_blocks"].append((text, box))
            active["all_blocks"].append((text, box))
    finish_active()
    return dict(result)
