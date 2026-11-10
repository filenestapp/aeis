"""Content gates independent of whether OCR successfully found options."""

import re

CONTENT_GATE_VERSION = "2026-09-12.1"
EXPLICIT_CHOICE = re.compile(r"^\s*\(?([1-4])\)\s*(\S(?:.*\S)?)\s*$")


def recover_explicit_choices(question, lines, expected):
    """Recover four explicitly numbered, vertically aligned source choices."""
    if not expected:
        return
    matches = [(index, line, EXPLICIT_CHOICE.fullmatch(line.text))
               for index, line in enumerate(lines)]
    matches = [(index, line, match) for index, line, match in matches if match]
    if [match.group(1) for _, _, match in matches] != ["1", "2", "3", "4"]:
        return
    boxes = [line.box for _, line, _ in matches]
    if not all(boxes):
        return
    heights = [max(1, box[3] - box[1]) for box in boxes]
    if max(box[0] for box in boxes) - min(box[0] for box in boxes) > max(heights):
        return
    if any(b[1] <= a[1] for a, b in zip(boxes, boxes[1:])):
        return
    first = matches[0][0]
    stem = "\n".join(line.text for line in lines[:first]).strip()
    if not stem:
        return
    question["stem"] = stem
    question["options_json"] = [{"key": m.group(1), "text": m.group(2)} for _, _, m in matches]
    question["question_type"] = "mcq"
    question["expected_option_count"] = 4


def enforce_content_gates(question, subject, expected):
    """Require source evidence for mathematics and independently declared MCQs."""
    if expected:
        question["expected_option_count"] = 4
        question["question_type"] = "mcq"
        keys = [str(option.get("key")) for option in question.get("options_json", [])]
        if keys != ["1", "2", "3", "4"]:
            question["quality_status"] = "review"
            question["parse_status"] = "needs_review"
    if re.search(r"math", subject, re.I):
        # OCR confidence cannot establish preservation of mathematical
        # operators or two-dimensional structure. Require visual review.
        question["quality_status"] = "review"
        question["parse_status"] = "needs_review"
        question["visual_review_required"] = True
        start, end = question.get("page_start"), question.get("page_end")
        if start:
            question["source_location_json"] = [
                {"page": page, "bbox": None} for page in range(start, (end or start) + 1)
            ]
