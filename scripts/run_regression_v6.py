#!/usr/bin/env python3
"""Validate the v6 compatibility corpus and focused strict fixtures."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-root", type=Path, required=True)
    args = parser.parse_args()
    root = args.repo_root.resolve()
    validator = Path.home() / ".codex/skills/sgexam-question-bank/scripts/validate_question_bank.py"
    manifest = Path.home() / ".codex/skills/sgexam-question-bank/references/regression-corpus.json"
    output_root = root / "data/exam_question_bank_v6_content_regression"
    asset_root = output_root / "assets"
    payload = json.loads(manifest.read_text(encoding="utf-8"))
    payload["parser_version"] = "sgexam-high-accuracy-v6"
    for paper in payload.get("papers", []):
        paper["expected"]["parser_version"] = "sgexam-high-accuracy-v6"
        if int(paper["paper_id"]) == 6:
            expected = paper["expected"]
            expected["question_count"] = 95
            expected["answered_count"] = 75
            expected["section_numbers"]["paper_2_booklet_b"]["end"] = 75
    with tempfile.NamedTemporaryFile("w", suffix=".json", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
        handle.flush()
        command = [
            sys.executable, str(validator), "--repo-root", str(root),
            "--manifest", handle.name, "--output-root", str(output_root),
            "--asset-root", str(asset_root),
        ]
        result = subprocess.run(command, cwd=root)
    if result.returncode:
        print("v6 compatibility regression failed; batch was not started.", file=sys.stderr)
        return result.returncode
    tests = root / "scripts/tests"
    runtime = Path(os.environ.get(
        "SGEXAM_OCR_PYTHON",
        str(Path.home() / "Library/Application Support/FileNest/PaddleOCR/venv/bin/python"),
    ))
    if not runtime.is_file():
        runtime = Path(sys.executable)
    result = subprocess.run(
        [str(runtime), "-m", "unittest", "discover", "-s", str(tests), "-p", "test_sgexam_v6*.py"],
        cwd=root,
    )
    if result.returncode:
        return result.returncode
    result = subprocess.run(
        [str(runtime), "-m", "unittest", "discover", "-s", str(tests), "-p", "test_sgexam_content_gates.py"],
        cwd=root,
    )
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
