"""Source-backed tests for conservative numeric option repairs."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

from corpus import private_corpus


REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPT_ROOT = REPO_ROOT / "scripts"
sys.path.insert(0, str(SCRIPT_ROOT))

from build_sgexam_high_accuracy_v6 import visual_lines  # noqa: E402
from import_sgexam_question_bank import LayoutBlock, PageText  # noqa: E402
from sgexam_option_repairs import repair_options  # noqa: E402


AUDIT_190 = REPO_ROOT / "data/exam_question_bank_review/.ocr_cache"
BASELINE_168 = REPO_ROOT / "data/exam_question_bank_review/0a0bdb763772da7f28ef625edbc13403e75165c1eaa74d11df5fbf6142017ff8/questions.json"


def source_page_190() -> PageText:
    payload = json.loads((AUDIT_190 / "190.json").read_text())
    pages = payload.get("pages", payload) if isinstance(payload, dict) else payload
    item = pages[1]
    return PageText(
        number=item["number"], text=item["text"], method=item["method"],
        confidence=item["confidence"], blocks=[LayoutBlock(**block) for block in item["blocks"]],
        render_scale=item.get("render_scale", 1.0), render_size=tuple(item["render_size"]),
    )


class OptionRepairTests(unittest.TestCase):
    @private_corpus
    def test_restores_190_question_1_numeric_option_order_from_geometry(self) -> None:
        page = source_page_190()
        question = {
            "stem": "We can communicate our body language to capture the attention of our audience.\non",
            "options_json": [
                {"key": "1", "text": "over"},
                {"key": "2", "text": "from"},
                {"key": "3", "text": "through"},
            ],
            "answer_text": "4",
            "quality_status": "accepted",
            "parse_status": "parsed",
        }

        repair_options(question, visual_lines(page)[:8], page, 1)

        self.assertEqual(question["options_json"], [
            {"key": "1", "text": "on"},
            {"key": "2", "text": "over"},
            {"key": "3", "text": "from"},
            {"key": "4", "text": "through"},
        ])
        self.assertNotIn("\non", question["stem"])
        self.assertEqual(question["quality_status"], "review")
        self.assertEqual(question["option_repair_diagnostic"], "repaired_numeric_option_alignment")

    @private_corpus
    def test_does_not_depend_on_answer_value_four(self) -> None:
        page = source_page_190()
        question = {
            "stem": "Prompt\non",
            "options_json": [
                {"key": "1", "text": "over"},
                {"key": "2", "text": "from"},
                {"key": "3", "text": "through"},
            ],
            "answer_text": "1",
        }

        repair_options(question, visual_lines(page)[:8], page, 1)

        self.assertEqual([option["key"] for option in question["options_json"]], ["1", "2", "3", "4"])
        self.assertEqual(question["options_json"][0]["text"], "on")

    @private_corpus
    def test_accepts_expected_count_when_instruction_is_on_another_page(self) -> None:
        page = source_page_190()
        page.text = ""
        question = {
            "stem": "Prompt\non",
            "options_json": [
                {"key": "1", "text": "over"},
                {"key": "2", "text": "from"},
                {"key": "3", "text": "through"},
            ],
            "expected_option_count": 4,
        }

        repair_options(question, visual_lines(page)[:8], page, 1)

        self.assertEqual([option["text"] for option in question["options_json"]], ["on", "over", "from", "through"])

    @private_corpus
    def test_preserves_legitimate_alphabetic_shared_options(self) -> None:
        data = json.loads(BASELINE_168.read_text())
        question = next(item for item in data["questions"] if item["id"] == "paper_2_booklet_b-q30")
        original = json.loads(json.dumps(question))
        page = source_page_190()

        repair_options(question, visual_lines(page)[:8], page, 30)

        self.assertEqual(question, original)

    @private_corpus
    def test_marks_numeric_gap_review_when_source_geometry_is_not_proven(self) -> None:
        page = source_page_190()
        question = {
            "stem": "Unverified prompt",
            "options_json": [{"key": "1", "text": "one"}, {"key": "2", "text": "two"}, {"key": "3", "text": "three"}],
            "answer_text": "4",
        }

        repair_options(question, [], page, 99)

        self.assertEqual(question["quality_status"], "review")
        self.assertEqual(question["option_repair_diagnostic"], "missing_numeric_option_without_aligned_source_rows")


if __name__ == "__main__":
    unittest.main()
