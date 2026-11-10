from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlencode

from ..db import Database
from ..http import Document, Fetcher
from ..parsers import soup


BASE_URL = "https://schoolmatters.sg"
TRPC_URL = f"{BASE_URL}/api/trpc"
API_DELAY_SECONDS = 6.1
JC_START_YEAR = 2023
NSG_YEARS = range(2023, 2026)
POPULATION_URL = f"{BASE_URL}/population-demographics"


def _trpc_url(procedure: str, value: dict[str, object]) -> str:
    input_value = json.dumps({"json": value}, separators=(",", ":"))
    return f"{TRPC_URL}/{procedure}?{urlencode({'input': input_value})}"


def _query(fetcher: Fetcher, procedure: str, value: dict[str, object]) -> tuple[Document, object]:
    document = fetcher.get(_trpc_url(procedure, value))
    try:
        return document, json.loads(document.body)["result"]["data"]["json"]
    except (KeyError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError(f"School Matters API returned an unexpected {procedure} response") from exc


def _range(value: object) -> tuple[float | None, float | None]:
    if not isinstance(value, str):
        return None, None
    numbers = [float(item) for item in re.findall(r"\d+(?:\.\d+)?", value)]
    if not numbers:
        return None, None
    return min(numbers), max(numbers)


def _level(value: object) -> str:
    return {
        "Primary": "primary",
        "PRIMARY": "primary",
        "Secondary": "secondary",
        "SECONDARY": "secondary",
        "Pre-University": "jc",
        "JC": "jc",
    }.get(str(value), "unknown")


def _text(value: object, *keys: str) -> str:
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, dict):
        for key in keys:
            candidate = value.get(key)
            if isinstance(candidate, str) and candidate.strip():
                return candidate.strip()
    return ""


def _save_secondary_cutoffs(db: Database, document: Document, payload: object) -> int:
    if not isinstance(payload, list):
        raise ValueError("School Matters secondary cutoff response must be a list")
    year = str(date.today().year)
    written = 0
    columns = (
        ("ip", "IP", "non-affiliated"),
        ("pg3", "PG3", "non-affiliated"),
        ("pg2", "PG2", "non-affiliated"),
        ("pg1", "PG1", "non-affiliated"),
        ("ipAffiliated", "IP", "affiliated"),
        ("pg3Affiliated", "PG3", "affiliated"),
        ("pg2Affiliated", "PG2", "affiliated"),
        ("pg1Affiliated", "PG1", "affiliated"),
    )
    for item in payload:
        if not isinstance(item, dict):
            continue
        name = _text(item.get("schoolName"))
        if not name:
            continue
        institution_id = db.institution(name, "secondary", "schoolmatters", _text(item.get("schoolSlug")) or None)
        for key, stream, affiliation in columns:
            raw = _text(item.get(key))
            if not raw:
                continue
            score_low, score_high = _range(raw)
            db.conn.execute(
                """INSERT INTO admission_cutoffs
                   (institution_id, academic_year, stage, programme, stream, affiliation, score_system,
                    score_low, score_high, raw_value, source_document_id)
                   VALUES (?, ?, 'secondary', 'Secondary school admission', ?, ?, 'PSLE_AL_OR_PROFILE',
                           ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, year, stream, affiliation, score_low, score_high, raw, document.id),
            )
            written += 1
    return written


def _save_p1_ballots(db: Database, document: Document, payload: object) -> int:
    if not isinstance(payload, list):
        raise ValueError("School Matters P1 ballot response must be a list")
    written = 0
    for item in payload:
        if not isinstance(item, dict) or not isinstance(item.get("latestBallot"), dict):
            continue
        ballot = item["latestBallot"]
        name = _text(item.get("schoolName"))
        year = ballot.get("year")
        phase = _text(ballot.get("phase"))
        if not name or not isinstance(year, int) or not phase:
            continue
        success_rate = ballot.get("successRate")
        detail = f"Success rate: {success_rate}%" if isinstance(success_rate, (int, float)) else None
        institution_id = db.institution(name, "primary", "schoolmatters", _text(item.get("schoolSlug")) or None)
        db.conn.execute(
            """INSERT INTO p1_registration
               (institution_id, year, phase, vacancy, applicants, taken_up, ballot_detail, raw_value, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING""",
            (institution_id, year, phase, ballot.get("vacancy"), ballot.get("applied"), ballot.get("taken"),
             detail, json.dumps(ballot, ensure_ascii=False, sort_keys=True), document.id),
        )
        written += 1
    return written


def _save_jc_cutoffs(db: Database, document: Document, payload: object) -> int:
    if not isinstance(payload, list):
        raise ValueError("School Matters JC cutoff response must be a list")
    written = 0
    for item in payload:
        if not isinstance(item, dict) or not isinstance(item.get("latestCop"), dict):
            continue
        cutoff = item["latestCop"]
        name = _text(item.get("schoolName"))
        year = cutoff.get("year")
        if not name or not isinstance(year, int):
            continue
        institution_id = db.institution(name, "jc", "schoolmatters", _text(item.get("schoolSlug")) or None)
        for stream in ("Science", "Arts", "Commerce"):
            score_low = cutoff.get(f"{stream.lower()}Min")
            score_high = cutoff.get(f"{stream.lower()}Max")
            if score_low is None and score_high is None:
                continue
            raw = f"{score_low if score_low is not None else ''}-{score_high if score_high is not None else ''}".strip("-")
            db.conn.execute(
                """INSERT INTO admission_cutoffs
                   (institution_id, academic_year, stage, programme, stream, score_system,
                    score_low, score_high, raw_value, source_document_id)
                   VALUES (?, ?, 'jc', 'Junior college admission', ?, 'L1R5', ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, str(year), stream, score_low, score_high, raw, document.id),
            )
            written += 1
    return written


def _save_psle_insights(db: Database, document: Document, payload: object) -> int:
    if not isinstance(payload, list):
        raise ValueError("School Matters PSLE insight response must be a list")
    written = 0
    for item in payload:
        if not isinstance(item, dict):
            continue
        name = _text(item.get("schoolName"))
        year = item.get("year")
        if not name or not isinstance(year, int):
            continue
        institution_id = db.institution(name, "primary", "schoolmatters", _text(item.get("schoolSlug")) or None)
        db.conn.execute(
            """INSERT INTO school_performance_insights
               (institution_id, performance_year, score_min, score_max, students_in_range, cohort_size,
                percentage, top10_avg_al, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING""",
            (institution_id, year, item.get("scoreMin"), item.get("scoreMax"), item.get("studentsInRange"),
             item.get("cohortSize"), item.get("percentage"), item.get("top10AvgAl"), document.id),
        )
        written += 1
    return written


def collect_schoolmatters_data(db: Database, fetcher: Fetcher) -> int:
    """Collect public, aggregate School Matters admissions and PSLE insight data."""
    fetcher.delay = max(fetcher.delay, API_DELAY_SECONDS)
    secondary_document, secondary = _query(fetcher, "schools.getAllWithCOP", {})
    p1_document, p1 = _query(fetcher, "primarySchools.listWithBallotStats", {"phase": "2C"})
    psle_document, psle = _query(fetcher, "primarySchools.getAllPsleResults", {})
    written = _save_secondary_cutoffs(db, secondary_document, secondary)
    written += _save_p1_ballots(db, p1_document, p1)
    written += _save_psle_insights(db, psle_document, psle)
    for year in range(JC_START_YEAR, date.today().year + 1):
        document, cutoffs = _query(fetcher, "jcSchools.listWithCopStats", {"year": year})
        written += _save_jc_cutoffs(db, document, cutoffs)
    return written


def collect_schoolmatters_syf(db: Database, fetcher: Fetcher) -> int:
    """Collect public, aggregate SYF results into the existing CCA outcome model."""
    fetcher.delay = max(fetcher.delay, API_DELAY_SECONDS)
    written = 0
    offset = 0
    limit = 100
    while True:
        document, payload = _query(fetcher, "syf.getResults", {"limit": limit, "offset": offset})
        if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
            raise ValueError("School Matters SYF response must contain a results list")
        results = payload["results"]
        written += _save_syf_results(db, document, results)
        offset += len(results)
        db.conn.commit()
        if not results or offset >= payload.get("total", 0):
            return written


def _save_syf_results(db: Database, document: Document, results: list[object]) -> int:
    written = 0
    for item in results:
        if not isinstance(item, dict) or not isinstance(item.get("syfResultId"), int) or not isinstance(item.get("year"), int):
            continue
        school = item.get("school")
        name = _text(school, "schoolName", "name")
        activity = _text(item.get("category"), "categoryName", "name", "title", "categorySlug")
        if not activity:
            continue
        institution_id = None
        if name:
            institution_id = db.institution(name, _level(item.get("levelType")), "schoolmatters", _text(school, "schoolSlug") or None)
            db.conn.execute(
                """INSERT INTO cca_outcomes
                   (institution_id, year, category, activity, award, source_document_id)
                   VALUES (?, ?, 'SYF', ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, item["year"], activity, _text(item.get("award")), document.id),
            )
        db.conn.execute(
            """INSERT INTO school_syf_results
               (external_result_id, institution_id, result_year, category, level, award, video_json, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(external_result_id) DO UPDATE SET
                 institution_id=excluded.institution_id, result_year=excluded.result_year, category=excluded.category,
                 level=excluded.level, award=excluded.award, video_json=excluded.video_json,
                 source_document_id=excluded.source_document_id, collected_at=now()""",
            (item["syfResultId"], institution_id, item["year"], activity, _level(item.get("levelType")),
             _text(item.get("award")), json.dumps(item.get("video")) if item.get("video") is not None else None, document.id),
        )
        written += 1
    return written


def reconcile_schoolmatters_syf(db: Database, _: Fetcher | None = None) -> int:
    """Restore every SYF result from retained public API responses without re-fetching."""
    rows = db.conn.execute(
        """SELECT r.id, r.url, r.storage_path, r.content_type
           FROM raw_documents r JOIN crawl_runs cr ON cr.id=r.run_id
           WHERE cr.collector='schoolmatters-syf' ORDER BY r.id"""
    ).fetchall()
    written = 0
    for document_id, url, storage_path, content_type in rows:
        if "json" not in (content_type or ""):
            continue
        try:
            payload = json.loads(Path(str(storage_path)).read_bytes())["result"]["data"]["json"]
        except (OSError, KeyError, TypeError, json.JSONDecodeError):
            continue
        if isinstance(payload, dict) and isinstance(payload.get("results"), list):
            written += _save_syf_results(db, Document(int(document_id), str(url), b"", str(content_type)), payload["results"])
            db.conn.commit()
    return written


def _save_syf_videos(db: Database, document: Document, payload: object) -> int:
    if not isinstance(payload, dict) or not isinstance(payload.get("videos"), list):
        raise ValueError("School Matters SYF video response must contain a videos list")
    written = 0
    for item in payload["videos"]:
        if not isinstance(item, dict) or not isinstance(item.get("id"), int) or not isinstance(item.get("year"), int):
            continue
        school = item.get("school")
        name = _text(school, "schoolName", "name")
        institution_id = None
        if name:
            institution_id = db.institution(name, _level(item.get("levelType")), "schoolmatters", _text(school, "schoolSlug") or None)
        title = _text(item.get("title"))
        youtube_id = _text(item.get("youtubeId"))
        if not title or not youtube_id:
            continue
        db.conn.execute(
            """INSERT INTO syf_performance_videos
               (external_video_id, institution_id, performance_year, category, award, level, title, youtube_id,
                thumbnail_url, channel_name, published_at, is_verified, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING""",
            (item["id"], institution_id, item["year"], _text(item.get("category")), _text(item.get("award")) or None,
             _level(item.get("levelType")), title, youtube_id, _text(item.get("thumbnailUrl")) or None,
             _text(item.get("channelName")) or None, item.get("publishedAt"), bool(item.get("isVerified")), document.id),
        )
        written += 1
    return written


def collect_schoolmatters_syf_videos(db: Database, fetcher: Fetcher) -> int:
    fetcher.delay = max(fetcher.delay, API_DELAY_SECONDS)
    _, facets = _query(fetcher, "syf.getVideoFilterFacets", {})
    if not isinstance(facets, dict) or not isinstance(facets.get("availableYears"), list):
        raise ValueError("School Matters SYF video facets must contain available years")
    written = 0
    for year in facets["availableYears"]:
        if not isinstance(year, int):
            continue
        offset = 0
        while True:
            document, payload = _query(fetcher, "syf.getVideos", {"year": year, "limit": 100, "offset": offset})
            written += _save_syf_videos(db, document, payload)
            db.conn.commit()
            videos = payload.get("videos", []) if isinstance(payload, dict) else []
            total = payload.get("total", 0) if isinstance(payload, dict) else 0
            offset += len(videos)
            if not videos or offset >= total:
                break
    return written


def _save_nsg_placements(db: Database, document: Document, payload: object) -> int:
    if not isinstance(payload, dict) or not isinstance(payload.get("year"), int) or not isinstance(payload.get("sport"), dict):
        raise ValueError("School Matters NSG leaderboard response is incomplete")
    year = payload["year"]
    sport = _text(payload["sport"], "sportName")
    written = 0
    for competition in payload.get("divisions", []):
        if not isinstance(competition, dict) or not isinstance(competition.get("competitionId"), int):
            continue
        for placement in competition.get("placements", []):
            if not isinstance(placement, dict) or not isinstance(placement.get("position"), int):
                continue
            name = _text(placement.get("schoolName"))
            if not name:
                continue
            institution_id = db.institution(name, _level(competition.get("level")), "schoolmatters", _text(placement.get("schoolSlug")) or None)
            db.conn.execute(
                """INSERT INTO school_nsg_placements
                   (institution_id, competition_id, result_year, sport, level, division, gender, position, source_document_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, competition["competitionId"], year, sport, _level(competition.get("level")),
                 _text(competition.get("division")), _text(competition.get("gender")), placement["position"], document.id),
            )
            written += 1
    return written


def _collect_schoolmatters_nsg(db: Database, fetcher: Fetcher, levels: tuple[str, ...]) -> int:
    fetcher.delay = max(fetcher.delay, API_DELAY_SECONDS)
    sport_years: set[tuple[str, int]] = set()
    for year in NSG_YEARS:
        for level in levels:
            _, sports = _query(fetcher, "nsg.getSports", {"level": level, "year": year})
            if not isinstance(sports, list):
                raise ValueError("School Matters NSG sports response must be a list")
            for sport in sports:
                if isinstance(sport, dict) and _text(sport.get("sportSlug")):
                    sport_years.add((_text(sport.get("sportSlug")), year))
    written = 0
    for sport_slug, year in sorted(sport_years, key=lambda item: (item[1], item[0])):
        document, leaderboard = _query(fetcher, "nsg.getSportYearLeaderboard", {"sportSlug": sport_slug, "year": year})
        written += _save_nsg_placements(db, document, leaderboard)
        db.conn.commit()
    return written


def collect_schoolmatters_nsg(db: Database, fetcher: Fetcher) -> int:
    return _collect_schoolmatters_nsg(db, fetcher, ("PRIMARY", "SECONDARY", "JC"))


def collect_schoolmatters_nsg_jc(db: Database, fetcher: Fetcher) -> int:
    return _collect_schoolmatters_nsg(db, fetcher, ("JC",))


def _population_rows(bundle: bytes) -> list[dict[str, object]]:
    match = re.search(r"gkt=(\{.*?\}),Fy=", bundle.decode(errors="replace"))
    if match is None:
        raise ValueError("School Matters bundle does not contain population demographics")
    json_text = re.sub(r"([,{])([A-Za-z][A-Za-z0-9_]*)\s*:", r'\1"\2":', match.group(1))
    data = json.loads(json_text)
    if not isinstance(data, dict):
        raise ValueError("School Matters population demographics are not an object")
    return [row for row in data.values() if isinstance(row, dict)]


def collect_schoolmatters_demographics(db: Database, fetcher: Fetcher) -> int:
    page = fetcher.get(POPULATION_URL)
    asset = next((str(node["src"]) for node in soup(page.body).select("script[src]") if "index-" in str(node["src"]) and str(node["src"]).endswith(".js")), None)
    if asset is None:
        raise ValueError("School Matters population page does not reference its application bundle")
    bundle = fetcher.get(asset if asset.startswith("http") else f"{BASE_URL}{asset}")
    written = 0
    for row in _population_rows(bundle.body):
        name = _text(row.get("name"))
        values = [row.get(key) for key in ("children0to4", "children5to9", "children10to14", "adults30to34", "adults35to39", "adults40to44", "adults45to49", "totalResidents")]
        if not name or not all(isinstance(value, int) for value in values):
            continue
        children_0_to_4, children_5_to_9, children_10_to_14, adults_30_to_34, adults_35_to_39, adults_40_to_44, adults_45_to_49, total_residents = values
        primary_school_age = children_5_to_9 + children_10_to_14
        parent_age = adults_30_to_34 + adults_35_to_39 + adults_40_to_44 + adults_45_to_49
        demand_index = children_0_to_4 / children_10_to_14 if children_10_to_14 else 0
        demand_trend = "increasing" if demand_index > 1.1 else "decreasing" if demand_index < 0.9 else "stable"
        db.conn.execute(
            """INSERT INTO district_demographics
               (district, census_year, children_0_to_4, children_5_to_9, children_10_to_14,
                adults_30_to_34, adults_35_to_39, adults_40_to_44, adults_45_to_49, total_residents,
                primary_school_age, secondary_school_age, parent_age, future_school_demand_index, demand_trend,
                source_document_id)
               VALUES (?, 2020, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING""",
            (name, children_0_to_4, children_5_to_9, children_10_to_14, adults_30_to_34, adults_35_to_39,
             adults_40_to_44, adults_45_to_49, total_residents, primary_school_age, children_10_to_14,
             parent_age, demand_index, demand_trend, bundle.id),
        )
        written += 1
    return written


def collect_schoolmatters_insights(db: Database, fetcher: Fetcher) -> int:
    """Collect every public School Matters insight other than education news."""
    return (
        collect_schoolmatters_syf(db, fetcher)
        + collect_schoolmatters_syf_videos(db, fetcher)
        + collect_schoolmatters_nsg(db, fetcher)
        + collect_schoolmatters_demographics(db, fetcher)
    )
