"""Regression checks for numerical diagrams and conservative label recovery."""
import json
import sys
import unittest
from pathlib import Path

from corpus import private_corpus

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
from build_sgexam_high_accuracy_v6 import augmented_candidates, question_candidate
from import_sgexam_question_bank import LayoutBlock, Line, PageText


class BuilderSafetyTests(unittest.TestCase):
    @private_corpus
    def test_large_numerical_gap_cannot_create_many_questions_at_one_line(self):
        raw = json.loads((ROOT / 'data/exam_question_bank_review/.ocr_cache/1262.json').read_text())[46]
        page = PageText(raw['number'], raw['text'], raw['method'], raw['confidence'],
                        [LayoutBlock(**block) for block in raw['blocks']], raw['render_scale'], tuple(raw['render_size']))
        inferred = [row for row in augmented_candidates(page, (6, 15)) if row[3]]
        self.assertLessEqual(len(inferred), 1)
        self.assertEqual(len({row[1] for row in inferred}), len(inferred))

    def test_dimension_cannot_be_a_question_label(self):
        page = PageText(1, '', 'ocr', 1.0, render_size=(1200, 1600))
        for text in ('16 cm', '20 cm', '29 cm'):
            with self.subTest(text=text):
                self.assertIsNone(question_candidate(Line(text, 1, 'ocr', 1.0, [120, 400, 200, 420]), page))

    @private_corpus
    def test_missing_image_question_is_assigned_to_its_actual_page(self):
        path = ROOT / 'data/exam_question_bank_review_v6/7db213d5c666cc3cb4104fa86e1243baaacd6300c2e3791f24f041be2f3e811d/questions.json'
        payload = json.loads(path.read_text())
        question = next(q for q in payload['questions'] if q['id'] == 'paper_1_booklet_a-q7')
        self.assertEqual(question['source']['question_page'], 6)
        self.assertTrue(question['assets'])


if __name__ == '__main__':
    unittest.main()
