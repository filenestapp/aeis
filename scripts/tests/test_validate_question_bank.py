"""Focused contract tests for the SGExam question-bank validator."""

from __future__ import annotations

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


VALIDATOR_PATH = Path("/Users/USER/.codex/skills/sgexam-question-bank/scripts/validate_question_bank.py")
SPEC = importlib.util.spec_from_file_location("validate_question_bank", VALIDATOR_PATH)
assert SPEC and SPEC.loader
VALIDATOR = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VALIDATOR)


def question(
    *,
    question_id: str = "section-q1",
    sequence: int = 1,
    number: int | None = 1,
    answer: dict | None = None,
    **overrides: object,
) -> dict:
    payload = {
        "id": question_id,
        "sequence": sequence,
        "source_question_number": number,
        "section": "Section A",
        "type": "single_choice",
        "stem": "Choose the correct answer.",
        "options": [
            {"key": "1", "text": "One"},
            {"key": "2", "text": "Two"},
            {"key": "3", "text": "Three"},
        ],
        "source": {"question_page": 1, "page_end": 1, "answer_sheet_pages": []},
        "quality_status": "accepted",
    }
    if answer is not None:
        payload["answer"] = answer
    payload.update(overrides)
    return payload


def artifact(parser_version: str, questions: list[dict]) -> dict:
    answered_count = sum(
        VALIDATOR.has_answer_content(
            item.get("answer"),
            allow_part_answers=parser_version == "sgexam-high-accuracy-v6",
        )
        for item in questions
    )
    return {
        "schema_version": 1,
        "parser_version": parser_version,
        "exam": {"source_pages": 1},
        "questions": questions,
        "review_items": [],
        "quality_summary": {
            "quality_profile": "strict" if parser_version.endswith("v6") else "compat",
            "question_count": len(questions),
            "answered_count": answered_count,
            "review_question_count": 0,
            "review_item_count": 0,
            "asset_question_count": 0,
            "duplicate_id_count": 0,
            "structural_gate_passed": True,
        },
    }


class ValidateQuestionBankTest(unittest.TestCase):
    def test_wrong_type_does_not_bypass_declared_choices(self):
        report = self.validate(artifact("sgexam-high-accuracy-v6", [
            question(type="short_answer", options=[], expected_option_count=4)
        ]))
        self.assertIn("declared four-choice question cannot be another type", "\n".join(report["errors"]))

    def validate(self, payload: dict, asset_paths: tuple[str, ...] = ()) -> dict:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            asset_root = root / "assets"
            for asset_path in asset_paths:
                path = asset_root / asset_path
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"fixture")
            json_path = root / "questions.json"
            json_path.write_text(json.dumps(payload), encoding="utf-8")
            return VALIDATOR.validate_payload(json_path, asset_root, None, "fixture")

    def test_v5_baseline_payload_remains_valid(self) -> None:
        report = self.validate(artifact("sgexam-high-accuracy-v5", [question(answer={"value": "2", "option": "2"})]))
        self.assertTrue(report["passed"], report["errors"])

    def test_v5_preserves_historical_numeric_answer_with_alphabetic_options(self) -> None:
        report = self.validate(
            artifact(
                "sgexam-high-accuracy-v5",
                [
                    question(
                        answer={"value": "9"},
                        options=[
                            {"key": "A", "text": "One"},
                            {"key": "B", "text": "Two"},
                            {"key": "C", "text": "Three"},
                        ],
                    )
                ],
            )
        )
        self.assertTrue(report["passed"], report["errors"])

    def test_v6_allows_unnumbered_essay_with_stable_section_id_and_missing_source_answer(self) -> None:
        task = question(
            question_id="composition-mistake-task",
            number=None,
            type="essay",
            options=[],
            source={
                "question_page": 1,
                "page_end": 1,
                "answer_sheet_pages": [],
                "printed_question_number": None,
            },
            answer_status="missing_source",
            diagnostics=[{"code": "unnumbered_task"}],
        )
        report = self.validate(artifact("sgexam-high-accuracy-v6", [task]))
        self.assertTrue(report["passed"], report["errors"])
        self.assertEqual(report["metrics"]["missing_source_answer_ids"], ["composition-mistake-task"])

    def test_duplicate_section_and_source_number_fails(self) -> None:
        first = question(answer={"value": "1"})
        second = question(question_id="section-q1-copy", sequence=2, answer={"value": "1"})
        report = self.validate(artifact("sgexam-high-accuracy-v6", [first, second]))
        self.assertIn("duplicate section/source question numbers", "\n".join(report["errors"]))

    def test_numeric_choice_value_must_match_option_key_without_answer_option(self) -> None:
        report = self.validate(artifact("sgexam-high-accuracy-v6", [question(answer={"value": "4"})]))
        self.assertIn("numeric answer value is absent from options", "\n".join(report["errors"]))

    def test_declared_option_count_must_match_options(self) -> None:
        report = self.validate(
            artifact("sgexam-high-accuracy-v6", [question(answer={"value": "1"}, expected_option_count=4)])
        )
        self.assertIn("expected_option_count=4, got 3 options", "\n".join(report["errors"]))

    def test_v6_accepts_answer_parts_and_optional_source_printed_number(self) -> None:
        multipart = question(
            type="structured",
            options=[],
            source={
                "question_page": 1,
                "page_end": 1,
                "answer_sheet_pages": [],
                "printed_question_number": "31",
            },
            parts=[{"key": "a", "text": "Part a"}],
            answer={
                "parts": [
                    {
                        "label": "a",
                        "value": "42",
                        "page": 1,
                        "assets": ["answers/q31a.png"],
                    }
                ]
            },
            answer_status="extracted",
            diagnostics=[],
        )
        report = self.validate(artifact("sgexam-high-accuracy-v6", [multipart]), ("answers/q31a.png",))
        self.assertTrue(report["passed"], report["errors"])
        self.assertEqual(report["metrics"]["answered_count"], 1)

    def test_v6_part_validation_rejects_empty_duplicate_missing_assets_and_invalid_pages(self) -> None:
        multipart = question(
            type="structured",
            options=[],
            answer={
                "parts": [
                    {},
                    {"label": "a", "page": 2, "requires_image": True, "assets": []},
                    {"label": "A", "value": "answer", "page": 1, "assets": ["missing.png"]},
                ]
            },
        )
        report = self.validate(artifact("sgexam-high-accuracy-v6", [multipart]))
        errors = "\n".join(report["errors"])
        self.assertEqual(report["metrics"]["answered_count"], 0)
        self.assertIn("answer part 1: missing label", errors)
        self.assertIn("answer part 1: invalid page", errors)
        self.assertIn("answer part 2: page is outside the PDF", errors)
        self.assertIn("answer part 2: requires_image needs an asset", errors)
        self.assertIn("duplicate answer part label 'A' for parent 1", errors)
        self.assertIn("answer part 3: missing asset", errors)

    def test_v6_rejects_forged_answered_bank_ready(self) -> None:
        missing_answer = artifact("sgexam-high-accuracy-v6", [question()])
        missing_answer["quality_summary"]["answered_bank_ready"] = True
        missing_report = self.validate(missing_answer)
        self.assertIn("answered_bank_ready cannot be true: missing answers", "\n".join(missing_report["errors"]))

        review_question = artifact(
            "sgexam-high-accuracy-v6",
            [question(answer={"value": "1"}, quality_status="review", assets=["question.png"])],
        )
        review_question["quality_summary"].update(
            {"review_question_count": 1, "asset_question_count": 1, "answered_bank_ready": True}
        )
        review_report = self.validate(review_question, ("question.png",))
        self.assertIn("answered_bank_ready cannot be true: review questions=1", "\n".join(review_report["errors"]))

        invalid_answer = artifact("sgexam-high-accuracy-v6", [question(answer={"value": "4"})])
        invalid_answer["quality_summary"]["answered_bank_ready"] = True
        invalid_report = self.validate(invalid_answer)
        self.assertIn("answered_bank_ready cannot be true: validation errors are present", "\n".join(invalid_report["errors"]))


if __name__ == "__main__":
    unittest.main()
