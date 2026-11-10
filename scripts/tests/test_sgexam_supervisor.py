#!/usr/bin/env python3
"""Focused regression tests for SGExam supervisor checkpoint semantics."""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "run_sgexam_batch_supervisor.py"
SPEC = importlib.util.spec_from_file_location("sgexam_supervisor", SCRIPT)
assert SPEC and SPEC.loader
supervisor = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = supervisor
SPEC.loader.exec_module(supervisor)


class SupervisorCheckpointTests(unittest.TestCase):
    def test_checkpoint_deduplicates_retried_paper_ids(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            checkpoint = Path(directory) / "chunk.jsonl"
            checkpoint.write_text(
                "\n".join(
                    [
                        json.dumps({"paper_id": 11, "status": "failed"}),
                        json.dumps({"paper_id": 11, "status": "completed"}),
                        json.dumps({"paper_id": 12, "status": "completed"}),
                        "not json",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            self.assertEqual(supervisor.state_record_paper_ids(checkpoint), {11, 12})

    def test_selection_identity_captures_order_and_priority_levels(self) -> None:
        baseline = supervisor.selection_identity([5, 6, 9], [5, 6], "sgexam-v5")
        self.assertEqual(baseline["paper_count"], 3)
        self.assertEqual(baseline["priority_levels"], [5, 6])
        self.assertNotEqual(
            baseline["fingerprint"],
            supervisor.selection_identity([5, 9, 6], [5, 6], "sgexam-v5")["fingerprint"],
        )
        self.assertNotEqual(
            baseline["priority_levels"],
            supervisor.selection_identity([5, 6, 9], [6], "sgexam-v5")["priority_levels"],
        )
        self.assertNotEqual(
            baseline["fingerprint"],
            supervisor.selection_identity([5, 6, 9], [5, 6], "sgexam-v6")["fingerprint"],
        )

    def test_queue_snapshot_is_immutable_and_versioned(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            prefix = Path(directory) / "batch-state"
            v5 = supervisor.selection_identity([5, 6], [5, 6], "sgexam-v5")
            v6 = supervisor.selection_identity([5, 6], [5, 6], "sgexam-v6")
            queue_path = supervisor.queue_snapshot_path(prefix, v5)
            self.assertNotEqual(queue_path, supervisor.queue_snapshot_path(prefix, v6))
            supervisor.write_queue_snapshot(queue_path, [5, 6])
            self.assertEqual(json.loads(queue_path.read_text(encoding="utf-8")), {"paper_ids": [5, 6]})
            with self.assertRaises(RuntimeError):
                supervisor.write_queue_snapshot(queue_path, [6, 5])

    def test_priority_selection_queries_priority_ids_before_spillover(self) -> None:
        completed = subprocess.CompletedProcess(
            args=[], returncode=0, stdout="501|t\n502|t\n9|f\n", stderr=""
        )
        with patch.object(supervisor.subprocess, "run", return_value=completed) as run:
            papers = supervisor.query_selected_papers("postgresql://test", 250, [5, 6])
        self.assertEqual(papers, [(501, True), (502, True), (9, False)])
        query = run.call_args.args[0][-1]
        self.assertIn("p.primary_level IN (5,6)", query)
        self.assertIn("LIMIT 250", query)

    def test_spill_chunk_waits_for_earlier_priority_chunk(self) -> None:
        self.assertFalse(
            supervisor.priority_safe_to_start(250, 250, 400, [250], {0})
        )
        self.assertTrue(
            supervisor.priority_safe_to_start(250, 250, 400, [250], set())
        )


if __name__ == "__main__":
    unittest.main()
