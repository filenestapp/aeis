#!/usr/bin/env python3
"""Supervise resumable SGExam extraction until every selected paper is attempted.

The supervisor owns chunk scheduling, process recovery, and durable progress state.
The batch runner remains responsible for OCR, per-paper extraction, and validation.
"""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import logging
import os
import signal
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


LOGGER = logging.getLogger("sgexam-batch-supervisor")
STOP_REQUESTED = False


@dataclass
class ActiveJob:
    offset: int
    expected_paper_ids: frozenset[int]
    state_file: Path
    process: subprocess.Popen[Any]
    started_at: float


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def load_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default
    return payload if isinstance(payload, dict) else default


def write_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    os.replace(temporary, path)


def state_record_paper_ids(path: Path) -> set[int]:
    """Return distinct checkpointed paper IDs, ignoring malformed records."""
    if not path.is_file():
        return set()
    paper_ids: set[int] = set()
    try:
        with path.open(encoding="utf-8") as stream:
            for line in stream:
                if line.strip():
                    try:
                        record = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    paper_id = record.get("paper_id") if isinstance(record, dict) else None
                    if isinstance(paper_id, int) and not isinstance(paper_id, bool):
                        paper_ids.add(paper_id)
    except OSError:
        return set()
    return paper_ids


def parse_priority_levels(value: str) -> list[int]:
    return [int(level.strip()) for level in value.split(",") if level.strip()]


def query_selected_papers(
    dsn: str, total_papers: int, priority_levels: list[int]
) -> list[tuple[int, bool]]:
    """Freeze the same ordered dataset selection used by the batch runner."""
    if priority_levels:
        levels = ",".join(str(level) for level in priority_levels)
        query = f"""
            SELECT p.id, p.primary_level IN ({levels}) AS is_priority
            FROM practice_papers p
            JOIN practice_paper_files f
              ON f.practice_paper_id = p.id
             AND f.download_status = 'complete'
            WHERE f.local_path IS NOT NULL
            GROUP BY p.id, p.primary_level
            ORDER BY CASE WHEN p.primary_level IN ({levels}) THEN 0 ELSE 1 END, p.id
            LIMIT {total_papers}
        """
    else:
        query = f"""
            SELECT DISTINCT p.id, FALSE AS is_priority
            FROM practice_papers p
            JOIN practice_paper_files f
              ON f.practice_paper_id = p.id
             AND f.download_status = 'complete'
            WHERE f.local_path IS NOT NULL
            ORDER BY p.id
            LIMIT {total_papers}
        """
    result = subprocess.run(
        ["psql", dsn, "-At", "-v", "ON_ERROR_STOP=1", "-c", query],
        check=True,
        capture_output=True,
        text=True,
    )
    papers: list[tuple[int, bool]] = []
    for line in result.stdout.splitlines():
        if not line.strip():
            continue
        paper_id, is_priority = line.split("|", 1)
        papers.append((int(paper_id), is_priority == "t"))
    return papers


def priority_safe_to_start(
    offset: int,
    chunk_size: int,
    priority_paper_count: int,
    pending_offsets: list[int],
    active_offsets: set[int],
) -> bool:
    """Do not let a mixed priority/nonpriority chunk bypass earlier priority work."""
    if priority_paper_count == 0:
        return True
    earlier_priority_offsets = {
        candidate
        for candidate in [*pending_offsets, *active_offsets]
        if candidate != offset and candidate < priority_paper_count
    }
    is_spill_chunk = offset < priority_paper_count < offset + chunk_size
    return not (is_spill_chunk or offset >= priority_paper_count) or not earlier_priority_offsets


def selection_identity(
    paper_ids: list[int], priority_levels: list[int], expected_parser_version: str
) -> dict[str, Any]:
    identity = {
        "paper_ids": paper_ids,
        "priority_levels": priority_levels,
        "expected_parser_version": expected_parser_version,
    }
    fingerprint_input = json.dumps(identity, sort_keys=True, separators=(",", ":")).encode(
        "utf-8"
    )
    return {
        **identity,
        "paper_count": len(paper_ids),
        "fingerprint": hashlib.sha256(fingerprint_input).hexdigest(),
    }


def queue_snapshot_path(state_prefix: Path, selection: dict[str, Any]) -> Path:
    return state_prefix.parent / (
        f"{state_prefix.name}-queue-{selection['fingerprint'][:12]}.json"
    )


def write_queue_snapshot(path: Path, paper_ids: list[int]) -> None:
    """Create a selection snapshot once; never replace an existing snapshot."""
    payload = {"paper_ids": paper_ids}
    if path.exists():
        existing = load_json(path, {})
        if existing != payload:
            raise RuntimeError(f"Queue snapshot conflicts with frozen selection: {path}")
        return
    write_json_atomic(path, payload)


def existing_batch_pids(
    batch_runner: Path,
    ignored_pids: set[int] | None = None,
) -> list[int]:
    ignored_pids = ignored_pids or set()
    result = subprocess.run(
        ["pgrep", "-f", str(batch_runner)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode not in (0, 1):
        return []
    pids: list[int] = []
    for line in result.stdout.splitlines():
        try:
            pid = int(line.strip())
        except ValueError:
            continue
        if pid not in ignored_pids:
            pids.append(pid)
    return pids


def request_stop(signum: int, _frame: Any) -> None:
    global STOP_REQUESTED
    STOP_REQUESTED = True
    LOGGER.warning("Received signal %s; stopping after active jobs exit.", signum)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, required=True)
    parser.add_argument("--dsn", default="postgresql://localhost/schooldb")
    parser.add_argument("--total-papers", type=int, default=5490)
    parser.add_argument("--chunk-size", type=int, default=250)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument(
        "--priority-levels",
        default="",
        help="Comma-separated primary levels to process before all other levels.",
    )
    parser.add_argument(
        "--max-failures",
        type=int,
        default=250,
        help="Per-chunk failure budget; validation remains strict for every paper.",
    )
    parser.add_argument(
        "--output-root",
        type=Path,
        default=Path("data/exam_question_bank_review"),
    )
    parser.add_argument(
        "--asset-root",
        type=Path,
        default=Path("data/exam_question_bank_review/assets"),
    )
    parser.add_argument(
        "--cache-root",
        type=Path,
        default=Path("data/exam_question_bank_review/.ocr_cache"),
    )
    parser.add_argument(
        "--state-prefix",
        type=Path,
        default=Path("data/exam_question_bank_review/batch-state-v5-supervised"),
    )
    parser.add_argument(
        "--supervisor-state",
        type=Path,
        default=Path("data/exam_question_bank_review/supervisor-v5-state.json"),
    )
    parser.add_argument(
        "--status-file",
        type=Path,
        default=Path("data/exam_question_bank_review/supervisor-v5-status.json"),
    )
    parser.add_argument(
        "--lock-file",
        type=Path,
        default=Path("data/exam_question_bank_review/supervisor-v5.lock"),
    )
    parser.add_argument("--poll-seconds", type=float, default=5.0)
    parser.add_argument("--external-wait-seconds", type=float, default=15.0)
    parser.add_argument(
        "--builder",
        type=Path,
        default=Path("scripts/build_sgexam_high_accuracy.py"),
        help="Builder path forwarded to the batch runner.",
    )
    parser.add_argument(
        "--expected-parser-version",
        default="sgexam-high-accuracy-v5",
        help="Parser version required by the batch runner for resumable output.",
    )
    parser.add_argument(
        "--regression-script",
        type=Path,
        help="Optional regression script forwarded to the batch runner.",
    )
    parser.add_argument("--strict-quality-gates", action="store_true")
    parser.add_argument("--include-mixed-writing", action="store_true")
    parser.add_argument(
        "--exit-on-complete",
        action="store_true",
        help="Exit after completion instead of remaining idle for launchd KeepAlive.",
    )
    return parser.parse_args()


def resolve_path(repo_root: Path, path: Path) -> Path:
    return path if path.is_absolute() else repo_root / path


def save_runtime_state(
    path: Path,
    done_offsets: set[int],
    attempts: dict[int, int],
    pending_offsets: list[int],
    selection: dict[str, Any],
) -> None:
    write_json_atomic(
        path,
        {
            "updated_at": utc_now(),
            "done_offsets": sorted(done_offsets),
            "attempts": {str(key): value for key, value in sorted(attempts.items())},
            "pending_offsets": pending_offsets,
            "selection": selection,
        },
    )


def save_status(
    path: Path,
    phase: str,
    pending_offsets: list[int],
    active_jobs: dict[int, ActiveJob],
    done_offsets: set[int],
    extra: dict[str, Any] | None = None,
) -> None:
    payload: dict[str, Any] = {
        "updated_at": utc_now(),
        "pid": os.getpid(),
        "phase": phase,
        "pending_offsets": pending_offsets,
        "active_offsets": sorted(active_jobs),
        "active_pids": {str(offset): job.process.pid for offset, job in active_jobs.items()},
        "done_offsets": sorted(done_offsets),
    }
    if extra:
        payload.update(extra)
    write_json_atomic(path, payload)


def run(args: argparse.Namespace) -> int:
    repo_root = args.repo_root.resolve()
    batch_runner = Path(__file__).resolve().parent.parent / ".codex" / "skills" / "sgexam-question-bank" / "scripts" / "run_batch.py"
    if not batch_runner.is_file():
        batch_runner = Path.home() / ".codex" / "skills" / "sgexam-question-bank" / "scripts" / "run_batch.py"
    if not batch_runner.is_file():
        raise FileNotFoundError(f"batch runner is missing: {batch_runner}")

    output_root = resolve_path(repo_root, args.output_root)
    asset_root = resolve_path(repo_root, args.asset_root)
    cache_root = resolve_path(repo_root, args.cache_root)
    state_prefix = resolve_path(repo_root, args.state_prefix)
    supervisor_state = resolve_path(repo_root, args.supervisor_state)
    status_file = resolve_path(repo_root, args.status_file)
    lock_file_path = resolve_path(repo_root, args.lock_file)

    if args.total_papers <= 0 or args.chunk_size <= 0 or args.workers <= 0:
        raise ValueError("total-papers, chunk-size, and workers must be positive")
    if args.max_failures <= 0:
        raise ValueError("max-failures must be positive")

    lock_file_path.parent.mkdir(parents=True, exist_ok=True)
    lock_file = lock_file_path.open("w", encoding="utf-8")
    try:
        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        LOGGER.error("Another supervisor already owns %s.", lock_file_path)
        return 2

    priority_levels = parse_priority_levels(args.priority_levels)
    selected_papers = query_selected_papers(
        args.dsn, args.total_papers, priority_levels
    )
    selected_paper_ids = [paper_id for paper_id, _is_priority in selected_papers]
    priority_paper_count = sum(
        1 for _paper_id, is_priority in selected_papers if is_priority
    )
    selection = selection_identity(
        selected_paper_ids, priority_levels, args.expected_parser_version
    )
    queue_file = queue_snapshot_path(state_prefix, selection)
    write_queue_snapshot(queue_file, selected_paper_ids)
    selection["queue_file"] = str(queue_file)
    state = load_json(supervisor_state, {"done_offsets": [], "attempts": {}})
    all_offsets = list(range(0, len(selected_paper_ids), args.chunk_size))
    chunk_paper_ids = {
        offset: frozenset(selected_paper_ids[offset : offset + args.chunk_size])
        for offset in all_offsets
    }
    if state.get("selection") != selection:
        LOGGER.warning("Dataset selection changed; discarding prior completed chunk offsets.")
        state = {"done_offsets": [], "attempts": {}}
    done_offsets = {
        int(value) for value in state.get("done_offsets", []) if isinstance(value, int)
    }
    done_offsets.intersection_update(all_offsets)
    attempts = {
        int(key): int(value)
        for key, value in (state.get("attempts") or {}).items()
        if str(key).lstrip("-").isdigit()
    }
    pending_offsets = [offset for offset in all_offsets if offset not in done_offsets]
    active_jobs: dict[int, ActiveJob] = {}

    LOGGER.info(
        "Supervisor started: papers=%s chunks=%s workers=%s max_failures=%s priority_levels=%s",
        args.total_papers,
        len(all_offsets),
        args.workers,
        args.max_failures,
        priority_levels or "none",
    )

    while pending_offsets or active_jobs:
        if STOP_REQUESTED and not active_jobs:
            break
        external_pids = existing_batch_pids(batch_runner)
        if not STOP_REQUESTED and external_pids and not active_jobs:
            save_status(
                status_file,
                "waiting_for_existing_workers",
                pending_offsets,
                active_jobs,
                done_offsets,
                {"external_batch_pids": external_pids},
            )
            LOGGER.info("Waiting for existing batch workers to exit: %s", external_pids)
            time.sleep(args.external_wait_seconds)
            continue

        while (
            not STOP_REQUESTED
            and pending_offsets
            and len(active_jobs) < args.workers
            and priority_safe_to_start(
                pending_offsets[0],
                args.chunk_size,
                priority_paper_count,
                pending_offsets,
                set(active_jobs),
            )
            and not existing_batch_pids(
                batch_runner,
                {job.process.pid for job in active_jobs.values()},
            )
        ):
            offset = pending_offsets.pop(0)
            attempts[offset] = attempts.get(offset, 0) + 1
            state_file = state_prefix.parent / (
                f"{state_prefix.name}-{selection['fingerprint'][:12]}-{offset}.jsonl"
            )
            command = [
                sys.executable,
                str(batch_runner),
                "--repo-root",
                str(repo_root),
                "--dsn",
                args.dsn,
                "--limit",
                str(args.chunk_size),
                "--offset",
                str(offset),
                "--max-failures",
                str(args.max_failures),
                "--resume",
                "--output-root",
                str(args.output_root),
                "--asset-root",
                str(args.asset_root),
                "--cache-root",
                str(args.cache_root),
                "--state-file",
                str(state_file),
                "--queue-file",
                str(queue_file),
                "--builder",
                str(args.builder),
                "--expected-parser-version",
                args.expected_parser_version,
            ]
            if args.strict_quality_gates:
                command.append("--strict-quality-gates")
            if args.include_mixed_writing:
                command.append("--include-mixed-writing")
            if args.regression_script:
                command.extend(["--regression-script", str(args.regression_script)])
            if args.priority_levels:
                command.extend(["--priority-levels", args.priority_levels])
            LOGGER.info("Starting chunk offset=%s attempt=%s", offset, attempts[offset])
            process = subprocess.Popen(command, cwd=repo_root)
            active_jobs[offset] = ActiveJob(
                offset=offset,
                expected_paper_ids=chunk_paper_ids[offset],
                state_file=state_file,
                process=process,
                started_at=time.monotonic(),
            )
            save_runtime_state(
                supervisor_state, done_offsets, attempts, pending_offsets, selection
            )

        finished: list[int] = []
        for offset, job in active_jobs.items():
            return_code = job.process.poll()
            if return_code is None:
                continue
            finished.append(offset)
            completed_paper_ids = (
                state_record_paper_ids(job.state_file) & job.expected_paper_ids
            )
            missing_paper_ids = job.expected_paper_ids - completed_paper_ids
            elapsed = time.monotonic() - job.started_at
            if not missing_paper_ids:
                done_offsets.add(offset)
                LOGGER.info(
                    "Finished chunk offset=%s rc=%s paper_ids=%s/%s elapsed=%.1fs",
                    offset,
                    return_code,
                    len(completed_paper_ids),
                    len(job.expected_paper_ids),
                    elapsed,
                )
            elif STOP_REQUESTED:
                LOGGER.info(
                    "Chunk offset=%s exited during graceful stop with %s/%s paper IDs checkpointed.",
                    offset,
                    len(completed_paper_ids),
                    len(job.expected_paper_ids),
                )
            else:
                pending_offsets.append(offset)
                LOGGER.warning(
                    "Chunk offset=%s exited before exact-ID checkpoint completion rc=%s paper_ids=%s/%s missing=%s; requeueing",
                    offset,
                    return_code,
                    len(completed_paper_ids),
                    len(job.expected_paper_ids),
                    sorted(missing_paper_ids),
                )
        for offset in finished:
            del active_jobs[offset]

        save_runtime_state(
            supervisor_state, done_offsets, attempts, pending_offsets, selection
        )
        save_status(
            status_file,
            "stopping" if STOP_REQUESTED else "running",
            pending_offsets,
            active_jobs,
            done_offsets,
            {"total_chunks": len(all_offsets), "selection": selection},
        )
        if active_jobs or (pending_offsets and not STOP_REQUESTED):
            time.sleep(args.poll_seconds)

    save_runtime_state(supervisor_state, done_offsets, attempts, pending_offsets, selection)
    phase = "stopped" if STOP_REQUESTED else "completed"
    save_status(
        status_file,
        phase,
        pending_offsets,
        active_jobs,
        done_offsets,
        {"total_chunks": len(all_offsets), "selection": selection},
    )
    LOGGER.info("Supervisor %s: done_chunks=%s/%s", phase, len(done_offsets), len(all_offsets))
    if STOP_REQUESTED or args.exit_on_complete:
        return 0 if STOP_REQUESTED or not pending_offsets else 1

    # Keep launchd's KeepAlive process alive after successful completion, rather
    # than exiting and immediately being restarted into another completed run.
    while not STOP_REQUESTED:
        save_status(
            status_file,
            "completed",
            pending_offsets,
            active_jobs,
            done_offsets,
            {"total_chunks": len(all_offsets), "selection": selection},
        )
        time.sleep(args.poll_seconds)
    save_status(
        status_file,
        "stopped",
        pending_offsets,
        active_jobs,
        done_offsets,
        {"total_chunks": len(all_offsets), "selection": selection},
    )
    return 0


def main() -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    try:
        return run(parse_args())
    except Exception:
        LOGGER.exception("Supervisor crashed.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
