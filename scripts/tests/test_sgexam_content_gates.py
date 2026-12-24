"""Source-backed option recovery and import regression checks."""
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from corpus import private_corpus

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from sgexam_content_gates import enforce_content_gates, recover_explicit_choices
from build_sgexam_high_accuracy_v6 import visual_lines
from import_sgexam_question_bank import PageText, LayoutBlock
from stage_validated_question_bank import answer_fields, question_numbers, validate_candidate


class ContentGatesTests(unittest.TestCase):
    @private_corpus
    def test_rebuilt_source_case_keeps_choices_and_original_pixels(self):
        spec = json.loads((ROOT / 'scripts/sgexam_source_verified_1257_q3.json').read_text())
        file = ROOT / 'data/exam_question_bank_v6_content_regression' / spec['source_sha256'] / 'questions.json'
        payload = json.loads(file.read_text())
        q = next(q for q in payload['questions'] if q['id'] == spec['question_id'])
        self.assertEqual(q['type'], spec['type'])
        self.assertEqual(q['options'], spec['options'])
        self.assertEqual(q['answer']['option'], spec['answer']['option'])
        self.assertEqual(q['quality_status'], 'review')
        self.assertTrue(q['assets'])
        self.assertEqual(q['source']['question_page'], 2)

    @private_corpus
    def test_real_fraction_question_recovers_single_digit_choices(self):
        raw = json.loads((ROOT / 'data/exam_question_bank_review/.ocr_cache/1257.json').read_text())[1]
        page = PageText(raw['number'], raw['text'], raw['method'], raw['confidence'],
                        [LayoutBlock(**b) for b in raw['blocks']], raw['render_scale'], tuple(raw['render_size']))
        lines = [line for line in visual_lines(page) if line.box and line.box[1] >= 990]
        # The standalone printed question label is segmented separately.
        lines = [line for line in lines if line.text.strip() != '3']
        q = {'page_start': 2, 'page_end': 2, 'quality_status': 'accepted'}
        recover_explicit_choices(q, lines, True)
        self.assertEqual(q['options_json'], [{'key': str(i), 'text': value}
                         for i, value in enumerate(['9', '6', '3', '4'], 1)])
        enforce_content_gates(q, 'Maths', True)
        self.assertEqual(q['quality_status'], 'review')
        self.assertTrue(q['visual_review_required'])
        self.assertNotIn('1) 9', q['stem'])

    def test_missing_options_cannot_escape_choice_gate(self):
        q = {'question_type': 'short_answer', 'options_json': [], 'quality_status': 'accepted'}
        enforce_content_gates(q, 'Science', True)
        self.assertEqual(q['expected_option_count'], 4)
        self.assertEqual(q['question_type'], 'mcq')
        self.assertEqual(q['quality_status'], 'review')

    def test_question_parts_are_not_supplied_answers(self):
        answer, value, status = answer_fields({'parts': [{'label': 'a', 'text': 'Explain.'}]})
        self.assertEqual(status, 'missing')
        self.assertNotIn('parts', answer)

    def test_booklet_keys_match_legacy_convention(self):
        qs = [{'source_question_number': '3', 'section': section} for section in ['paper_1', 'paper_2']]
        self.assertEqual(question_numbers(qs), ['3-paper_1', '3-paper_2'])

    @private_corpus
    def test_old_v5_cannot_be_imported_even_when_old_validator_passes(self):
        target = ROOT / 'data/exam_question_bank_review/5a59c682892f7c1334d5f58770be232b2ee6111917f9b8ff19a354ad496deac5/questions.json'
        result, reason = validate_candidate(target, target.parent.parent / 'assets', lambda *a: {'passed': True})
        self.assertIsNone(result)
        self.assertIn('fallback is disabled', reason)
