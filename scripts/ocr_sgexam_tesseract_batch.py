#!/usr/bin/env python3
"""Run a fast, resumable OCR pass over exported empty SGExam paper folders.

PaddleOCR is reserved for high-value manual review because it is too slow for
thousands of papers. This pass uses the system Tesseract English model to
recover ordinary text questions quickly and leaves the original source and
review notes intact when OCR cannot produce a question block.
"""

from __future__ import annotations

import argparse
import io
import json
import re
import subprocess
import sys
from multiprocessing import get_context
from pathlib import Path
from typing import Any


def ocr_paper(task: tuple[str, str, int, float]) -> tuple[str, int, str]:
    output_dir_text, pdf_path_text, paper_id, scale = task
    output_dir = Path(output_dir_text)
    pdf_path = Path(pdf_path_text)
    try:
        import pypdfium2 as pdfium

        from scripts.export_sgexam_question_banks import export_csv, normalize_question
        from scripts.import_sgexam_question_bank import PageText, parse_questions

        document = pdfium.PdfDocument(str(pdf_path))
        page_texts: list[PageText] = []
        for index, page in enumerate(document):
            if index >= 200:
                break
            rendered = page.render(scale=scale, rev_byteorder=True).to_pil()
            buffer = io.BytesIO()
            rendered.save(buffer, format="PNG")
            result = subprocess.run(
                ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "6"],
                input=buffer.getvalue(),
                capture_output=True,
                text=False,
                timeout=90,
                check=False,
            )
            text = result.stdout.decode("utf-8", errors="replace").strip()
            page_texts.append(PageText(number=index + 1, text=text, method="ocr", confidence=0.75))

        metadata = json.loads((output_dir / "questions.json").read_text(encoding="utf-8"))
        paper_title = metadata.get("exam", {}).get("title", "")
        raw_questions = parse_questions(
            page_texts,
            solution_paper=bool(re.search(r"(?i)(answer|solution|marking|suggested)", paper_title)),
        )
        questions = [
            normalize_question(
                {
                    "question_number": item.get("question_number", ""),
                    "question_type": item.get("question_type", "short_answer"),
                    "stem": item.get("stem", ""),
                    "options_json": json.dumps(item.get("options_json", []), ensure_ascii=False),
                    "answer_text": item.get("answer_text") or "",
                    "source_text": item.get("source_text", ""),
                    "page_start": str(item.get("page_start") or ""),
                    "page_end": str(item.get("page_end") or ""),
                    "extraction_method": "ocr",
                    "confidence": str(item.get("confidence") or 0),
                    "quality_status": item.get("quality_status", "review"),
                    "parse_status": item.get("parse_status", "needs_review"),
                },
                sequence,
            )
            for sequence, item in enumerate(raw_questions, start=1)
        ]
        if questions:
            metadata["questions"] = questions
            metadata.setdefault("exam", {})["ocr_method"] = "tesseract-eng"
            metadata.setdefault("extraction_notes", []).append(
                "Questions were recovered with the fast Tesseract English OCR pass; visual, Chinese, and low-confidence items may need PaddleOCR or human review."
            )
            metadata["extraction_status"] = "ocr_recovered_with_review"
            (output_dir / "questions.json").write_text(
                json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
            )
            export_csv(output_dir / "questions.csv", questions)
            return output_dir.name, len(questions), "recovered"

        metadata.setdefault("exam", {})["ocr_method"] = "tesseract-eng"
        metadata.setdefault("extraction_notes", []).append(
            "Tesseract English OCR was attempted but did not produce a question block; use PaddleOCR or human review for this source."
        )
        metadata["extraction_status"] = "ocr_review_required"
        (output_dir / "questions.json").write_text(
            json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        return output_dir.name, 0, "review"
    except Exception as error:  # pragma: no cover - protects a long batch
        return output_dir.name, 0, f"error:{type(error).__name__}:{error}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("data/exam_question_bank"))
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--scale", type=float, default=1.0)
    args = parser.parse_args()
    repo_root = args.repo_root.resolve()
    root = (repo_root / args.root).resolve()
    tasks: list[tuple[str, str, int, float]] = []
    for output_dir in sorted(root.iterdir()):
        if not output_dir.is_dir() or output_dir.name == "assets":
            continue
        json_path = output_dir / "questions.json"
        if not json_path.is_file():
            continue
        metadata: dict[str, Any] = json.loads(json_path.read_text(encoding="utf-8"))
        if metadata.get("questions"):
            continue
        if metadata.get("extraction_status") in {"ocr_recovered_with_review", "ocr_review_required"}:
            continue
        paper_id = metadata.get("exam", {}).get("paper_id")
        source_pdf = metadata.get("exam", {}).get("source_pdf")
        if not isinstance(paper_id, int) or not source_pdf:
            continue
        tasks.append((str(output_dir), str(repo_root / source_pdf), paper_id, args.scale))
    if args.limit is not None:
        tasks = tasks[: max(0, args.limit)]
    if not tasks:
        print("no pending OCR tasks")
        return 0

    recovered = 0
    review = 0
    errors = 0
    context = get_context("spawn")
    with context.Pool(processes=max(1, args.workers)) as pool:
        for index, (_, question_count, status) in enumerate(pool.imap_unordered(ocr_paper, tasks), start=1):
            if status == "recovered":
                recovered += 1
            elif status == "review":
                review += 1
            elif status.startswith("error:"):
                errors += 1
            if index == 1 or index % 25 == 0 or index == len(tasks):
                print(
                    f"ocr={index}/{len(tasks)} recovered={recovered} review={review} errors={errors} questions_last={question_count}",
                    flush=True,
                )
    print(f"completed ocr={len(tasks)} recovered={recovered} review={review} errors={errors}")
    return 0


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    raise SystemExit(main())
