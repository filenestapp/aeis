"""Standalone tests for SGExam multipart-answer extraction."""

from __future__ import annotations

import importlib.util
import json
import unittest
from pathlib import Path

from corpus import private_corpus


ROOT = Path(__file__).resolve().parents[2]
HELPER_PATH = ROOT / "scripts" / "sgexam_answer_parts.py"
SPEC = importlib.util.spec_from_file_location("sgexam_answer_parts", HELPER_PATH)
assert SPEC and SPEC.loader
HELPER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(HELPER)


class AnswerPartsTest(unittest.TestCase):
    def test_accepts_all_printed_label_forms_and_keeps_continuations(self) -> None:
        pages = [
            {
                "number": 7,
                "blocks": [
                    {"text": "31a First line", "box": [10, 10, 100, 20]},
                    {"text": "continued cell", "box": [10, 22, 120, 32]},
                    {"text": "31(b) Second", "box": [10, 40, 100, 50]},
                    {"text": "Q32(a) Third", "box": [10, 60, 100, 70]},
                    {"text": "Q32c Fourth", "box": [10, 80, 100, 90]},
                    {"text": "Do Not Accept", "box": [180, 80, 280, 90]},
                    {"text": "Neighbour cell", "box": [180, 95, 280, 105]},
                ],
            }
        ]
        actual = HELPER.extract_part_answers(pages, [7])
        self.assertEqual([part["label"] for part in actual["31"]], ["a", "b"])
        self.assertEqual(actual["31"][0]["value"], "First line\ncontinued cell")
        self.assertEqual(actual["32"][0]["label"], "a")
        self.assertEqual(actual["32"][1]["value"], "Fourth")
        self.assertNotIn("Do Not Accept", actual["32"][1]["value"])

    def test_spaced_alphabetic_mcq_answers_are_not_part_labels(self) -> None:
        pages = [
            {
                "number": 7,
                "blocks": [
                    {"text": "Q26 A", "box": [10, 10, 100, 20]},
                    {"text": "Q31 B", "box": [10, 30, 100, 40]},
                    {"text": "Q32(a) Structured answer", "box": [10, 50, 240, 60]},
                ],
            }
        ]
        actual = HELPER.extract_part_answers(pages, [7])
        self.assertEqual(set(actual), {"32"})
        self.assertEqual(actual["32"][0]["label"], "a")
        self.assertEqual(actual["32"][0]["value"], "Structured answer")

    @private_corpus
    def test_cached_1571_answer_pages_have_all_expected_parents_and_visual_parts(self) -> None:
        cache_path = ROOT / "data/exam_question_bank_review/.ocr_cache/1571.json"
        pages = json.loads(cache_path.read_text(encoding="utf-8"))
        actual = HELPER.extract_part_answers(pages, [43, 44, 45, 46])
        self.assertEqual(set(actual), {str(number) for number in range(31, 42)})
        self.assertEqual([part["label"] for part in actual["32"]], ["a", "b", "c", "d"])
        self.assertEqual([part["label"] for part in actual["40"]], ["a", "b", "c"])
        self.assertEqual(actual["32"][0]["value"], "")
        self.assertTrue(actual["32"][0]["requires_image"])
        self.assertTrue(next(part for part in actual["40"] if part["label"] == "b")["requires_image"])
        self.assertTrue(next(part for part in actual["40"] if part["label"] == "c")["requires_image"])
        self.assertIn("simpler substances", actual["31"][1]["value"])
        self.assertIsNotNone(next(part for part in actual["40"] if part["label"] == "c")["bbox"])


if __name__ == "__main__":
    unittest.main()
