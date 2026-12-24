"""Parser checks on made-up pages, so they run without the private corpus.

They cover the same repairs as the tests marked private_corpus, which stay the
evidence for real papers. No text here comes from an exam paper.
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from build_sgexam_high_accuracy_v6 import augmented_candidates, visual_lines
from import_sgexam_question_bank import LayoutBlock, PageText
from sgexam_answer_parts import extract_part_answers
from sgexam_content_gates import CONTENT_GATE_VERSION, enforce_content_gates, recover_explicit_choices
from sgexam_layout import _needs_native_layout, detect_solution_copy_pages, prepare_pages
from sgexam_option_repairs import repair_options
from stage_validated_question_bank import load_validator, validate_candidate

SIZE = (1200, 1600)


def page(rows, number=1, text=None):
    """Build an OCR page from (text, left, top, width[, confidence[, height]]) rows."""
    blocks = [
        LayoutBlock(row[0], [row[1], row[2], row[1] + row[3], row[2] + (row[5] if len(row) > 5 else 24)],
                    row[4] if len(row) > 4 else 0.99)
        for row in rows
    ]
    return PageText(number, text if text is not None else "\n".join(row[0] for row in rows),
                    "ocr", 0.98, blocks, 2.0, SIZE)


def write_pdf(path, lines):
    """Write a one-page PDF whose text appears in the given order at (x, y)."""
    drawing = "".join(f"BT /F1 11 Tf {x} {y} Td ({text}) Tj ET\n" for text, x, y in lines).encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 5 0 R"
        b" /Resources << /Font << /F1 4 0 R >> >> >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length %d >>\nstream\n%sendstream" % (len(drawing), drawing),
    ]
    data, offsets = b"%PDF-1.4\n", []
    for index, body in enumerate(objects, 1):
        offsets.append(len(data))
        data += b"%d 0 obj\n%s\nendobj\n" % (index, body)
    start = len(data)
    data += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    path.write_bytes(data + b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % start)


class OptionRepairTests(unittest.TestCase):
    """The first of four option rows was read as part of the stem."""

    def source(self, marker=True, instruction=True):
        rows = [("Choose the answer (1, 2, 3 or 4) for each blank.", 150, 100, 800)] if instruction else []
        rows += [("1", 155, 200, 18), ("The kite was painted ____.", 210, 200, 500),
                 ("teal", 262, 260, 60), ("amber", 262, 288, 70), ("violet", 262, 316, 80), ("maroon", 262, 344, 90)]
        if marker:
            rows.append(("on@#", 209, 256, 40, 0.2, 116))
        return page(rows)

    def question(self, **values):
        return {"stem": "The kite was painted ____.\nteal", "quality_status": "accepted", "parse_status": "parsed",
                "options_json": [{"key": "1", "text": "amber"}, {"key": "2", "text": "violet"}, {"key": "3", "text": "maroon"}],
                **values}

    def test_restores_the_missing_option_whatever_the_answer_is(self):
        for answer in ("4", "1"):
            with self.subTest(answer=answer):
                source, question = self.source(), self.question(answer_text=answer)
                repair_options(question, visual_lines(source), source, 1)
                self.assertEqual(question["options_json"], [
                    {"key": "1", "text": "teal"}, {"key": "2", "text": "amber"},
                    {"key": "3", "text": "violet"}, {"key": "4", "text": "maroon"}])
                self.assertEqual(question["stem"], "The kite was painted ____.")
                self.assertEqual(question["quality_status"], "review")
                self.assertEqual(question["option_repair_diagnostic"], "repaired_numeric_option_alignment")

    def test_accepts_a_declared_count_when_the_instruction_is_elsewhere(self):
        source, question = self.source(instruction=False), self.question(expected_option_count=4)
        repair_options(question, visual_lines(source), source, 1)
        self.assertEqual([option["text"] for option in question["options_json"]], ["teal", "amber", "violet", "maroon"])

    def test_leaves_alphabetic_options_alone(self):
        source = self.source()
        question = self.question(options_json=[{"key": key, "text": key * 3} for key in "ABCDEFGH"])
        original = json.loads(json.dumps(question))
        repair_options(question, visual_lines(source), source, 1)
        self.assertEqual(question, original)

    def test_unproven_geometry_is_sent_to_review_unchanged(self):
        source, question = self.source(marker=False), self.question()
        options = json.loads(json.dumps(question["options_json"]))
        repair_options(question, visual_lines(source), source, 1)
        self.assertEqual(question["options_json"], options)
        self.assertEqual(question["quality_status"], "review")
        self.assertEqual(question["option_repair_diagnostic"], "missing_numeric_option_without_aligned_source_rows")


class ContentGateTests(unittest.TestCase):
    def test_recovers_single_digit_choices_and_requires_visual_review(self):
        rows = [("What number goes in the box?", 330, 1000, 420)]
        for index, value in enumerate(["7", "5", "2", "8"]):
            rows += [(f"{index + 1})", 328, 1060 + 50 * index, 30), (value, 372, 1060 + 50 * index, 16)]
        question = {"page_start": 2, "page_end": 2, "quality_status": "accepted"}
        recover_explicit_choices(question, visual_lines(page(rows, number=2)), True)
        self.assertEqual(question["options_json"],
                         [{"key": str(i), "text": value} for i, value in enumerate(["7", "5", "2", "8"], 1)])
        self.assertEqual(question["stem"], "What number goes in the box?")
        enforce_content_gates(question, "Maths", True)
        self.assertEqual(question["quality_status"], "review")
        self.assertTrue(question["visual_review_required"])

    def test_only_current_strict_v6_output_can_be_staged(self):
        def candidate(**changes):
            payload = {
                "parser_version": "sgexam-high-accuracy-v6", "content_gate_version": CONTENT_GATE_VERSION,
                "exam": {"source_pages": 1}, "review_items": [],
                "questions": [{
                    "id": "a-q1", "sequence": 1, "source_question_number": 1, "section": "a", "type": "short_answer",
                    "stem": "Name a colour.", "answer": {"value": "teal"}, "assets": ["q1.png"],
                    "source": {"question_page": 1, "page_end": 1}, "quality_status": "accepted"}],
                "quality_summary": {
                    "quality_profile": "strict", "question_count": 1, "answered_count": 1, "review_question_count": 0,
                    "review_item_count": 0, "asset_question_count": 1, "duplicate_id_count": 0, "structural_gate_passed": True},
                **changes}
            with tempfile.TemporaryDirectory() as directory:
                target = Path(directory) / "paper" / "questions.json"
                assets = Path(directory) / "assets"
                target.parent.mkdir()
                assets.mkdir()
                (assets / "q1.png").write_bytes(b"fixture")
                target.write_text(json.dumps(payload))
                return validate_candidate(target, assets, load_validator())

        payload, reason = candidate()
        self.assertIsNone(reason)
        self.assertEqual(len(payload["questions"]), 1)
        for changes, expected in (
            ({"parser_version": "sgexam-high-accuracy-v5"}, "fallback is disabled"),
            ({"content_gate_version": "2000-01-01.1"}, "predates current content gates"),
        ):
            with self.subTest(expected=expected):
                payload, reason = candidate(**changes)
                self.assertIsNone(payload)
                self.assertIn(expected, reason)


class AnswerPartTests(unittest.TestCase):
    def test_native_text_pages_keep_parents_and_flag_visual_answers(self):
        pages = [
            {"number": 8, "text": "31a ignored, not an answer page"},
            {"number": 9, "text": "School : Example\n31a (i) teal\n(ii) amber\n31b Mixing gives violet.\n32a\n32b Draw a kite."},
            {"number": 10, "text": "33a first\n33b second\n33c third"},
        ]
        actual = extract_part_answers(pages, [9, 10])
        self.assertEqual({parent: [part["label"] for part in parts] for parent, parts in actual.items()},
                         {"31": ["a", "b"], "32": ["a", "b"], "33": ["a", "b", "c"]})
        self.assertEqual(actual["31"][0]["value"], "(i) teal\n(ii) amber")
        self.assertFalse(actual["31"][1]["requires_image"])
        self.assertEqual(actual["32"][0]["value"], "")
        self.assertTrue(actual["32"][0]["requires_image"])
        self.assertTrue(actual["32"][1]["requires_image"])
        self.assertEqual(actual["33"][0]["page"], 10)

    def test_answer_boxes_cover_label_and_continuation(self):
        pages = [{"number": 1, "blocks": [
            {"text": "40c", "box": [10, 10, 40, 20]}, {"text": "teal", "box": [60, 30, 90, 45]}]}]
        self.assertEqual(extract_part_answers(pages, [1])["40"][0]["bbox"], [10, 10, 90, 45])


class BuilderTests(unittest.TestCase):
    def rows(self, following):
        return ([("6 Which colour is the kite?", 150, 200, 500)]
                + [(f"({key}) colour {key}", 210, 200 + 40 * key, 200) for key in range(1, 5)]
                + [("Which colour is the string?", 210, 420, 500)]
                + [(f"({key}) shade {key}", 210, 420 + 40 * key, 200) for key in range(1, 5)]
                + [(f"{following} Which colour is the tail?", 150, 640, 500)])

    def test_one_lost_label_is_inferred_but_a_large_gap_is_not(self):
        for following, inferred in ((8, [7]), (15, [])):
            with self.subTest(following=following):
                records = augmented_candidates(page(self.rows(following)), (6, 15))
                self.assertEqual([record[0] for record in records if record[3]], inferred)
                self.assertEqual([record[0] for record in records if not record[3]], [6, following])


class LayoutTests(unittest.TestCase):
    def test_recovers_detached_labels_from_the_pdf_in_visual_order(self):
        bodies = ["What colour is the kite?", "Why does the string bend?", "Name one more colour."]
        labels = ["71", "72", "73"]
        lines = [(label, 50, 700 - 60 * i) for i, label in enumerate(labels)]
        lines += [(body, 90, 700 - 60 * i) for i, body in enumerate(bodies)]
        native = PageText(1, "\n".join(labels + bodies), "text", 1.0)
        self.assertTrue(_needs_native_layout(native))
        with tempfile.TemporaryDirectory() as directory:
            pdf = Path(directory) / "synthetic.pdf"
            write_pdf(pdf, lines)
            recovered, = prepare_pages([native], pdf)
        self.assertEqual(recovered.text.splitlines(), [f"{label} {body}" for label, body in zip(labels, bodies)])
        self.assertEqual(recovered.render_size, (600, 800))
        for block in recovered.blocks:
            left, top, right, bottom = block.box
            self.assertTrue(0 <= left < right <= 600 and 0 <= top < bottom <= 800, block.box)

    def test_ordinary_pages_do_not_need_native_layout(self):
        for text in ("71 What colour is the kite?\n72 Why?", "71\n72\n73\nteal\namber", "1\n5\n9\nWhat colour is it?"):
            with self.subTest(text=text):
                self.assertFalse(_needs_native_layout(PageText(1, text, "text", 1.0)))

    def test_finds_a_repeated_four_up_appendix_only_at_the_end(self):
        words = [f"word{chr(97 + i)}{chr(97 + j)}" for i in range(6) for j in range(6)]
        originals = [page([(" ".join(words[i * 9:(i + 1) * 9] * 2), 100, 100, 900)], number=i + 1) for i in range(4)]

        def four_up(number, repeated=True):
            text = " ".join(words[:18] if repeated else [word[::-1] for word in words[:18]])
            return page([(f"cell {n}", 100 + 600 * (n % 2), 100 + 70 * (n // 2), 200) for n in range(40)],
                        number=number, text=text)

        source = page([(" ".join(words[:18]), 100, 100, 900)], number=5)
        appendix = [four_up(6), four_up(7), four_up(8)]
        self.assertEqual(detect_solution_copy_pages([*originals, source, *appendix]), {6, 7, 8})
        trailing = [page([("plain closing text", 100, 100, 300)], number=n) for n in (9, 10, 11)]
        self.assertEqual(detect_solution_copy_pages([*originals, source, *appendix, *trailing]), set())
        fresh = [four_up(6, False), four_up(7, False)]
        self.assertEqual(detect_solution_copy_pages([*originals, source, *fresh]), set())


if __name__ == "__main__":
    unittest.main()
