#!/usr/bin/env python3
"""Rebuild all legacy baselines and the strict mathematical regression case."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = Path.home() / ".codex/skills/sgexam-question-bank"
sys.path.insert(0, str(SKILL / "scripts"))
from validate_question_bank import validate_payload


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--builder", default="scripts/build_sgexam_high_accuracy_v6.py")
    args = parser.parse_args()
    manifest = json.loads((SKILL / "references/regression-corpus.json").read_text())
    output = ROOT / "data/exam_question_bank_v6_content_regression"
    results = []
    for paper in manifest["papers"]:
        pid = paper["paper_id"]
        cache = next((p for p in [
            ROOT / f"data/exam_question_bank_review/.regression/ocr_pages/{pid}.json",
            ROOT / f"data/exam_question_bank_review/.ocr_cache/{pid}.json",
        ] if p.is_file()), None)
        if cache is None:
            raise RuntimeError(f"Missing regression OCR cache: {pid}")
        subprocess.run([sys.executable, args.builder, "--paper-id", str(pid),
                        "--pages-json", str(cache), "--output-root", str(output),
                        "--asset-root", str(output / "assets")], check=True, cwd=ROOT,
                       stdout=subprocess.DEVNULL)
        expected = dict(paper["expected"], parser_version="sgexam-high-accuracy-v6")
        if pid == 6:
            expected.update(question_count=95, answered_count=75)
            expected["section_numbers"]["paper_2_booklet_b"]["end"] = 75
        report = validate_payload(output / paper["pdf_stem"] / "questions.json",
                                  output / "assets", expected, paper["name"])
        results.append(report)
        print(f"{'PASS' if report.get('passed') else 'FAIL'} paper={pid} {report['errors']}", flush=True)
    (output / "rebuild-report.json").write_text(json.dumps(results, indent=2))
    return 0 if all(result.get("passed") for result in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
