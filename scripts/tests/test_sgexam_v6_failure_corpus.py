"""Acceptance checks for the isolated 2026-09-09 SGExam failure corpus.

These tests intentionally fail against staged output until the source-observed
facts are represented. Missing source data must remain unresolved/reviewable;
it must not be converted into an accepted answer.
"""

from __future__ import annotations

import json
import re
import unittest
from collections import Counter
from pathlib import Path

from corpus import private_corpus


ROOT = Path(__file__).resolve().parents[2]
CORPUS = json.loads((ROOT / "scripts/sgexam_v6_failure_corpus.json").read_text(encoding="utf-8"))


def sample(paper_id: int) -> dict:
    return next(item for item in CORPUS["samples"] if item["paper_id"] == paper_id)


def payload(paper_id: int) -> dict:
    spec = sample(paper_id)
    path = ROOT / "data/exam_question_bank_review_v6" / spec["output_stem"] / "questions.json"
    return json.loads(path.read_text(encoding="utf-8"))


def number(question: dict) -> int | None:
    value = question.get("source_question_number")
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def questions_by_number(document: dict) -> dict[int, dict]:
    return {value: question for question in document["questions"] if (value := number(question)) is not None}


def source_pages(question: dict) -> set[int]:
    pages = set(question.get("source_pages") or [])
    for asset in question.get("assets") or []:
        pages.update(int(value) for value in re.findall(r"(?:-p-|page-)(\d+)", asset))
    return pages


@private_corpus
class FailureCorpusTests(unittest.TestCase):
    def test_2030_chinese_ranges_dialogue_and_inline_options(self) -> None:
        spec, document = sample(2030), payload(2030)
        questions = questions_by_number(document)
        self.assertEqual(document["quality_summary"]["question_count"], spec["question_count"])
        self.assertEqual(document["quality_summary"]["answered_count"], spec["answered_count"])
        self.assertEqual(sorted(questions), list(range(spec["exact_question_numbers"][0], 41)))
        for question_number in range(26, 30):
            self.assertEqual(len(questions[question_number].get("options") or []), 8)
        for question_number in range(16, 21):
            self.assertEqual(len(questions[question_number].get("options") or []), 4)

    def test_1015_unnumbered_writing_is_present_and_unanswered(self) -> None:
        expected, document = sample(1015)["one_unanswered_writing_task"], payload(1015)
        questions = document["questions"]
        self.assertEqual(document["quality_summary"]["question_count"], expected["question_count"])
        self.assertEqual(document["quality_summary"]["answered_count"], expected["answered_count"])
        self.assertEqual(len(questions), expected["question_count"])
        question = questions[0]
        self.assertIsNone(question.get("source_question_number"))
        self.assertFalse(question.get("answer"), "No source answer may be invented for the essay.")

    def test_1571_structured_answers_keep_each_parent(self) -> None:
        spec, document = sample(1571), payload(1571)
        questions = questions_by_number(document)
        self.assertEqual(sorted(questions), list(range(1, 42)))
        for question_number in range(31, 42):
            self.assertTrue(
                questions[question_number].get("answer_parts")
                or (questions[question_number].get("answer") or {}).get("parts"),
                question_number,
            )
        for question_number, expected_page in spec["source_page_by_question"].items():
            self.assertIn(expected_page, source_pages(questions[int(question_number)]))
        for question_number, fragments in spec["structured_stem_fragments"].items():
            stem = questions[int(question_number)].get("stem") or ""
            for fragment in fragments:
                self.assertIn(fragment, stem)

    def test_1262_excludes_solved_copies_and_unsafe_inferences(self) -> None:
        spec, document = sample(1262), payload(1262)
        self.assertEqual(len(document["questions"]), spec["exact_question_count"])
        self.assertEqual(document["quality_summary"]["answered_count"], spec["answered_count"])
        identities = [(item.get("section"), item.get("source_question_number")) for item in document["questions"]]
        self.assertFalse([key for key, count in Counter(identities).items() if count > 1])
        pages = {item.get("page"): item for item in document.get("page_audit", [])}
        for page in range(47, 57):
            self.assertEqual(pages.get(page, {}).get("role"), "solution_review", page)
        self.assertFalse(any(item.get("answer_from_blank_unit") for item in document["questions"]))
        question_lookup = {
            f"{item.get('section')}:{number(item)}": item for item in document["questions"]
        }
        for identity, expected_page in spec["source_page_by_component_number"].items():
            self.assertIn(expected_page, source_pages(question_lookup[identity]), identity)
        inference_regions = document.get("inference_regions") or []
        self.assertFalse(any(item.get("inference_count", 0) > spec["max_same_region_inferences"] for item in inference_regions))
        self.assertIs(
            document["quality_summary"].get("answered_bank_ready"),
            spec["answered_bank_ready"],
            "A valid question layout with no trustworthy answers is not ready as an answered bank.",
        )

    def test_116_keeps_paper_two_tail_and_isolates_answerless_components(self) -> None:
        spec, document = sample(116), payload(116)
        paper_two = [item for item in document["questions"] if str(item.get("section", "")).startswith("paper_2")]
        self.assertEqual(sorted(number(item) for item in paper_two), list(range(1, 81)))
        self.assertEqual(document["quality_summary"]["question_count"], spec["question_count"])
        self.assertEqual(document["quality_summary"]["answered_count"], spec["answered_count"])
        self.assertEqual(document["quality_summary"]["section_question_counts"], spec["section_question_counts"])
        question_lookup = {
            f"{item.get('section')}:{number(item)}": item for item in document["questions"]
        }
        for identity, expected_page in spec["source_page_by_component_number"].items():
            self.assertIn(expected_page, source_pages(question_lookup[identity]), identity)
        for section in ("paper_1", "writing_page_2", "writing_page_4"):
            items = [item for item in document["questions"] if item.get("section") == section]
            self.assertTrue(all(not item.get("answer") for item in items), section)

    def test_190_preserves_mcq_and_records_source_conflict_for_review(self) -> None:
        spec, document = sample(190), payload(190)
        first = questions_by_number(document)[1]
        self.assertEqual([option.get("text") for option in first.get("options") or []], spec["q1_options"])
        self.assertEqual((first.get("answer") or {}).get("option"), spec["q1_answer_option"])
        option_by_key = {option.get("key"): option.get("text") for option in first.get("options") or []}
        self.assertEqual(option_by_key.get(spec["q1_answer_option"]), spec["q1_answer_text"])
        conflicts = [item for item in document.get("review_items", []) if str(item.get("source_question_number")) == "81"]
        self.assertTrue(conflicts, "Printed Q81(ii) must remain a source conflict under review.")
        self.assertTrue(any(item.get("review_required") for item in conflicts))


if __name__ == "__main__":
    unittest.main()
