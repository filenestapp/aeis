"""Source-backed tests for the isolated SGExam layout helper."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

from corpus import private_corpus


REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPT_ROOT = REPO_ROOT / "scripts"
sys.path.insert(0, str(SCRIPT_ROOT))

from import_sgexam_question_bank import LayoutBlock, PageText  # noqa: E402
from sgexam_layout import _needs_native_layout, detect_solution_copy_pages, prepare_pages  # noqa: E402


OCR_CACHE = REPO_ROOT / "data/exam_question_bank_review/.ocr_cache"
RAW_PDFS = REPO_ROOT / "data/raw/sgexam"
PDF_116 = RAW_PDFS / "8135ce665e4d7d5d0b204dd53aef8791818254e6fd665885dad4550f83e1f9b9.pdf"


def load_pages(path: Path) -> list[PageText]:
    payload = json.loads(path.read_text())
    pages = payload.get("pages", payload) if isinstance(payload, dict) else payload
    return [
        PageText(
            number=item["number"], text=item["text"], method=item["method"],
            confidence=item["confidence"],
            blocks=[LayoutBlock(**block) for block in item.get("blocks") or []],
            render_scale=item.get("render_scale", 1.0),
            render_size=tuple(item["render_size"]) if item.get("render_size") else None,
        )
        for item in pages
    ]


class LayoutTests(unittest.TestCase):
    @private_corpus
    def test_recovers_page_116_detached_labels_with_render_coordinates(self) -> None:
        pages = load_pages(OCR_CACHE / "116.json")
        prepared = prepare_pages(pages, PDF_116)
        page = prepared[28]

        self.assertEqual(page.method, "text")
        self.assertEqual(page.render_size, (596, 843))
        self.assertTrue(page.blocks)
        self.assertTrue(page.blocks[1].text.startswith("71 In paragraph 1"))
        self.assertTrue(page.blocks[1].box)
        left, top, right, bottom = page.blocks[1].box
        self.assertGreaterEqual(left, 0)
        self.assertGreaterEqual(top, 0)
        self.assertLessEqual(right, page.render_size[0])
        self.assertLessEqual(bottom, page.render_size[1])

    @private_corpus
    def test_detects_terminal_four_up_solution_copy_in_1262(self) -> None:
        pages = load_pages(OCR_CACHE / "1262.json")
        self.assertEqual(detect_solution_copy_pages(pages), set(range(47, 57)))

    @private_corpus
    def test_does_not_mark_existing_regression_baselines(self) -> None:
        cache_dir = REPO_ROOT / "data/exam_question_bank_review/.regression/ocr_pages"
        cache_paths = sorted(cache_dir.glob("*.json"))
        self.assertEqual(len(cache_paths), 23)
        for path in cache_paths:
            with self.subTest(cache=path.name):
                self.assertEqual(detect_solution_copy_pages(load_pages(path)), set())

    @private_corpus
    def test_does_not_prepare_native_baseline_pages(self) -> None:
        cache_dir = REPO_ROOT / "data/exam_question_bank_review/.regression/ocr_pages"
        for path in sorted(cache_dir.glob("*.json")):
            with self.subTest(cache=path.name):
                self.assertFalse(any(_needs_native_layout(page) for page in load_pages(path)))


if __name__ == "__main__":
    unittest.main()
