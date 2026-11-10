from __future__ import annotations

import argparse
import os
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path

from .collectors import (
    collect_datagov_postsecondary,
    collect_datagov_private_institutions,
    collect_amity_official,
    collect_onemap_coordinates,
    collect_private_official,
    reconcile_institution_profiles,
    collect_kaki_jc,
    collect_kaki_secondary,
    collect_kaki_universities,
    collect_kaki_preschool_fees,
    collect_kaki_statistics_rankings,
    collect_moe_schools,
    collect_moe_aeis,
    collect_moe_supplements,
    collect_moe_knowledge,
    collect_moe_news,
    collect_moe_primary_syllabus,
    analyse_moe_primary_syllabus,
    repair_moe_knowledge,
    collect_nsg_reconcile,
    collect_nsg_results,
    collect_schoolmatters_data,
    collect_schoolmatters_demographics,
    collect_schoolmatters_insights,
    collect_schoolmatters_nsg,
    collect_schoolmatters_nsg_jc,
    reconcile_schoolmatters_syf,
    collect_schoolmatters_syf,
    collect_schoolmatters_syf_videos,
    collect_schlah_cca,
    collect_kaki_polytechnics,
    collect_sgexam_pdfs,
    collect_sgexam_papers,
    collect_sgschooling_cutoffs,
    collect_sgschooling_p1,
    collect_sgschooling_p1_live,
    collect_sgschooling_pv,
)
from .db import Database
from .http import Fetcher


COLLECTORS = {
    "moe-schools": ("moe", collect_moe_schools),
    "moe-supplements": ("moe", collect_moe_supplements),
    "moe-knowledge": ("moe", collect_moe_knowledge),
    "moe-aeis": ("moe", collect_moe_aeis),
    "moe-news": ("moe", collect_moe_news),
    "moe-primary-syllabus": ("moe", collect_moe_primary_syllabus),
    "moe-primary-syllabus-analysis": ("moe", analyse_moe_primary_syllabus),
    "moe-knowledge-repair": ("moe", repair_moe_knowledge),
    "nsg-results": ("nsg", collect_nsg_results),
    "nsg-reconcile": ("nsg", collect_nsg_reconcile),
    "sgschooling-p1": ("sgschooling", collect_sgschooling_p1),
    "sgschooling-p1-live": ("sgschooling", collect_sgschooling_p1_live),
    "sgschooling-pv": ("sgschooling", collect_sgschooling_pv),
    "sgschooling-cutoffs": ("sgschooling", collect_sgschooling_cutoffs),
    "schlah-cca": ("schlah", collect_schlah_cca),
    "sgexam-papers": ("sgexam", collect_sgexam_papers),
    "sgexam-pdfs": ("sgexam", collect_sgexam_pdfs),
    "schoolmatters-data": ("schoolmatters", collect_schoolmatters_data),
    "schoolmatters-demographics": ("schoolmatters", collect_schoolmatters_demographics),
    "schoolmatters-insights": ("schoolmatters", collect_schoolmatters_insights),
    "schoolmatters-nsg": ("schoolmatters", collect_schoolmatters_nsg),
    "schoolmatters-nsg-jc": ("schoolmatters", collect_schoolmatters_nsg_jc),
    "schoolmatters-syf-reconcile": ("schoolmatters", reconcile_schoolmatters_syf),
    "schoolmatters-syf": ("schoolmatters", collect_schoolmatters_syf),
    "schoolmatters-syf-videos": ("schoolmatters", collect_schoolmatters_syf_videos),
    "datagov-postsecondary": ("data-gov-sg", collect_datagov_postsecondary),
    "datagov-private-institutions": ("data-gov-sg", collect_datagov_private_institutions),
    "amity-official": ("amity-official", collect_amity_official),
    "onemap-coordinates": ("onemap", collect_onemap_coordinates),
    "private-official": ("private-official", collect_private_official),
    "reconcile-institution-profiles": ("institution-reconcile", reconcile_institution_profiles),
    "kaki-secondary": ("sgschoolkaki", collect_kaki_secondary),
    "kaki-jc": ("sgschoolkaki", collect_kaki_jc),
    "kaki-polytechnics": ("sgschoolkaki", collect_kaki_polytechnics),
    "kaki-universities": ("sgschoolkaki", collect_kaki_universities),
    "kaki-preschool-fees": ("sgschoolkaki", collect_kaki_preschool_fees),
    "kaki-statistics-rankings": ("sgschoolkaki", collect_kaki_statistics_rankings),
}


def parse_years(value: str) -> list[int]:
    years: set[int] = set()
    for part in value.split(","):
        part = part.strip()
        if "-" in part:
            start, end = (int(item) for item in part.split("-", 1))
            years.update(range(start, end + 1))
        else:
            years.add(int(part))
    if not years or min(years) < 2000 or max(years) > 2100:
        raise argparse.ArgumentTypeError("years must be between 2000 and 2100")
    return sorted(years)


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="schooldb")
    root.add_argument(
        "--dsn",
        default=os.getenv("DATABASE_URL", "postgresql://schooldb:schooldb@localhost:5432/schooldb"),
        help="PostgreSQL DSN; defaults to DATABASE_URL",
    )
    root.add_argument("--migrations", type=Path, default=Path("db/migrations"))
    sub = root.add_subparsers(dest="command", required=True)
    sub.add_parser("init", help="create the PostgreSQL schema")
    collect = sub.add_parser("collect", help="run one collector")
    collect.add_argument("collector", choices=[*COLLECTORS, "all"])
    collect.add_argument("--years", type=parse_years, default=parse_years("2009-2026"),
                         help="P1 years, e.g. 2021-2026 or 2024,2026")
    collect.add_argument("--raw-dir", type=Path, default=Path("data/raw"))
    collect.add_argument("--delay", type=float, default=1.0,
                         help="minimum seconds between requests in one run")
    collect.add_argument("--limit", type=int,
                         help="maximum number of SGExam PDFs or SGSchoolKaki detail pages to process")
    collect.add_argument("--details", action="store_true",
                         help="for kaki-preschool-fees, also fetch each centre detail page for programme fees")
    return root


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    db = Database(args.dsn)
    db.init(args.migrations)
    if args.command == "init":
        print("PostgreSQL schema initialized")
        db.close()
        return 0
    names = list(COLLECTORS) if args.collector == "all" else [args.collector]
    total = 0
    try:
        for name in names:
            source, function = COLLECTORS[name]
            started = datetime.now(timezone.utc).isoformat()
            cur = db.conn.execute(
                """INSERT INTO crawl_runs(source_id, collector, started_at, status)
                   VALUES (?, ?, ?, 'running') RETURNING id""",
                (db.source_id(source), name, started),
            )
            run_id = int(cur.fetchone()[0])
            fetcher = Fetcher(db, args.raw_dir / source, run_id, args.delay)
            try:
                if name == "sgschooling-p1":
                    count = function(db, fetcher, args.years)
                elif name == "sgexam-pdfs":
                    count = function(db, fetcher, args.limit)
                elif name == "kaki-preschool-fees":
                    count = function(db, fetcher, include_details=args.details, detail_limit=args.limit)
                elif name == "onemap-coordinates":
                    count = function(db, fetcher, limit=args.limit)
                elif name == "private-official":
                    count = function(db, fetcher, limit=args.limit)
                else:
                    count = function(db, fetcher)
            except Exception as exc:
                db.conn.execute(
                    "UPDATE crawl_runs SET finished_at=?, status='failed', error=? WHERE id=?",
                    (datetime.now(timezone.utc).isoformat(), str(exc), run_id),
                )
                db.conn.commit()
                raise
            db.conn.execute(
                "UPDATE crawl_runs SET finished_at=?, status='succeeded', records_written=? WHERE id=?",
                (datetime.now(timezone.utc).isoformat(), count, run_id),
            )
            db.conn.commit()
            total += count
            print(f"{name}: {count} records")
    except Exception:
        traceback.print_exc()
        db.close()
        return 1
    db.close()
    print(f"total: {total} records")
    return 0


if __name__ == "__main__":
    sys.exit(main())
