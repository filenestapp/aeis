from __future__ import annotations

import json
import re
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from ..db import Database
from ..http import Fetcher
from ..parsers import cell_lines, integer, soup


SINGAPORE = ZoneInfo("Asia/Singapore")
MONTHS = {
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}


def collect_sgschooling_p1(db: Database, fetcher: Fetcher, years: list[int]) -> int:
    written = 0
    for year in years:
        url = f"https://sgschooling.com/year/{year}/"
        document = fetcher.get(url)
        page = soup(document.body)
        table = page.select_one("table")
        if table is None:
            raise ValueError(f"P1 table not found: {url}")
        phases = [cell.get_text(" ", strip=True).replace("Phase ", "")
                  for cell in table.select_one("tr").select("th,td")[1:]]
        school_name: str | None = None
        values: dict[str, list[str]] = {}

        def flush() -> int:
            if school_name is None:
                return 0
            institution_id = db.institution(school_name, "primary", "sgschooling")
            total = integer(values.get("vacancy", [""])[0])
            count = 0
            for index, phase in enumerate(phases):
                vacancy = _at(values.get("vacancy"), index + 1)
                applied = _at(values.get("applied"), index + 1)
                taken = _at(values.get("taken"), index + 1)
                if not any(integer(x) is not None for x in (vacancy, applied, taken)):
                    continue
                ballot = None
                if taken and re.search(r"\bSC", taken):
                    ballot = taken[taken.find("SC"):]
                db.conn.execute(
                    """INSERT OR REPLACE INTO p1_registration
                       (institution_id, year, phase, vacancy, applicants, taken_up, total_vacancy,
                        ballot_detail, raw_value, source_document_id)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (institution_id, year, phase, integer(vacancy), integer(applied), integer(taken),
                     total, ballot, " | ".join(x or "" for x in (vacancy, applied, taken)), document.id),
                )
                count += 1
            return count

        for row in table.select("tr")[1:]:
            cells = row.select("th,td")
            if not cells:
                continue
            label = cells[0].get_text(" ", strip=True)
            if not label.startswith("↳"):
                written += flush()
                school_name = label
                values = {}
            elif "Vacancy" in label:
                values["vacancy"] = [label, *[c.get_text(" ", strip=True) for c in cells[1:]]]
            elif "Applied" in label:
                values["applied"] = [label, *[c.get_text(" ", strip=True) for c in cells[1:]]]
            elif "Taken" in label:
                values["taken"] = [label, *[c.get_text(" ", strip=True) for c in cells[1:]]]
        written += flush()
    return written


def collect_sgschooling_p1_live(db: Database, fetcher: Fetcher) -> int:
    """Capture the current SGSchooling P1 window and the latest live table."""
    home_url = "https://sgschooling.com/"
    home_document = fetcher.get(home_url)
    home = soup(home_document.body)
    year = _homepage_year(home)
    if year is None:
        raise ValueError(f"P1 registration year not found: {home_url}")

    dates_url = f"https://sgschooling.com/blog/key-dates-for-{year}-p1-registration"
    dates_document = fetcher.get(dates_url)
    windows = _registration_windows(dates_document.body, year)
    if not windows:
        raise ValueError(f"P1 registration date table not found: {dates_url}")

    written = 0
    for window in windows:
        db.conn.execute(
            """INSERT INTO p1_registration_windows
               (year, phase, opens_at, closes_at, results_on, raw_value, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT (year, phase, source_document_id) DO UPDATE SET
                 opens_at = EXCLUDED.opens_at,
                 closes_at = EXCLUDED.closes_at,
                 results_on = EXCLUDED.results_on,
                 raw_value = EXCLUDED.raw_value""",
            (year, window["phase"], window["opens_at"], window["closes_at"], window["results_on"],
             window["raw_value"], dates_document.id),
        )
        written += 1

    snapshot = _live_snapshot(home, year)
    if snapshot is not None:
        db.conn.execute(
            """INSERT INTO p1_registration_live_snapshots
               (year, live_phase, opens_at, closes_at, total_days, source_state,
                next_phase, next_eligible, raw_value, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT (year, source_document_id) DO UPDATE SET
                 live_phase = EXCLUDED.live_phase,
                 opens_at = EXCLUDED.opens_at,
                 closes_at = EXCLUDED.closes_at,
                 total_days = EXCLUDED.total_days,
                 source_state = EXCLUDED.source_state,
                 next_phase = EXCLUDED.next_phase,
                 next_eligible = EXCLUDED.next_eligible,
                 raw_value = EXCLUDED.raw_value,
                 retrieved_at = now()""",
            (year, snapshot["live_phase"], snapshot["opens_at"], snapshot["closes_at"],
             snapshot["total_days"], snapshot["source_state"], snapshot["next_phase"],
             snapshot["next_eligible"], snapshot["raw_value"], home_document.id),
        )
        written += 1

    written += collect_sgschooling_p1(db, fetcher, [year])
    return written


def _homepage_year(page) -> int | None:
    heading = page.select_one(".home-hero__eyebrow")
    text = heading.get_text(" ", strip=True) if heading else page.get_text(" ", strip=True)[:1000]
    match = re.search(r"P1\s+Registration\s+(20\d{2})", text, re.IGNORECASE)
    return int(match.group(1)) if match else None


def _registration_windows(body: bytes, year: int) -> list[dict[str, object]]:
    page = soup(body)
    table = page.select_one("table")
    if table is None:
        return []
    rows: list[dict[str, object]] = []
    for row in table.select("tr")[1:]:
        cells = row.select("th,td")
        if len(cells) < 4:
            continue
        phase = cells[0].get_text(" ", strip=True)
        if not phase:
            continue
        start = cells[1].get_text(" ", strip=True)
        end = cells[2].get_text(" ", strip=True)
        results = cells[3].get_text(" ", strip=True)
        opens_at = _parse_singapore_datetime(start, year, time(9, 0))
        closes_at = _parse_singapore_datetime(end, year, time(16, 30))
        results_on = _parse_singapore_date(results, year)
        if opens_at is None or closes_at is None:
            continue
        rows.append({
            "phase": phase,
            "opens_at": opens_at,
            "closes_at": closes_at,
            "results_on": results_on,
            "raw_value": " | ".join((phase, start, end, results)),
        })
    return rows


def _live_snapshot(page, year: int) -> dict[str, object] | None:
    scope = page.select_one("[data-p1-registration-timeline]")
    card = scope.select_one(":scope > article[data-p1-registration-window]") if scope else None
    if card is None:
        return None
    phase = card.select_one(".phase-card__phase")
    day = card.select_one("[data-p1-registration-day]")
    next_phase = page.select_one(".phase-next__phase")
    next_eligible = page.select_one(".phase-next__for")
    opens_raw = card.get("data-opens-at")
    closes_raw = card.get("data-closes-at")
    opens_at = _parse_iso_datetime(opens_raw)
    closes_at = _parse_iso_datetime(closes_raw)
    if not phase or opens_at is None or closes_at is None:
        return None
    total_days = None
    if day and day.get("data-p1-total-days"):
        try:
            total_days = int(day["data-p1-total-days"])
        except ValueError:
            total_days = None
    snapshot = {
        "live_phase": phase.get_text(" ", strip=True),
        "opens_at": opens_at,
        "closes_at": closes_at,
        "total_days": total_days,
        "source_state": scope.get("data-p1-timeline-state", ""),
        "next_phase": next_phase.get_text(" ", strip=True) if next_phase else "",
        "next_eligible": next_eligible.get_text(" ", strip=True) if next_eligible else "",
    }
    snapshot["raw_value"] = json.dumps(snapshot, default=str, ensure_ascii=False, sort_keys=True)
    return snapshot


def _parse_iso_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def _parse_singapore_datetime(value: str, year: int, fallback: time) -> datetime | None:
    parsed_date = _parse_singapore_date(value, year)
    if parsed_date is None:
        return None
    match = re.search(r",\s*(\d{1,2})(?:\.(\d{2}))?\s*(am|pm)\b", value, re.IGNORECASE)
    if not match:
        current_time = fallback
    else:
        hour = int(match.group(1))
        minute = int(match.group(2) or 0)
        meridiem = match.group(3).lower()
        if meridiem == "pm" and hour != 12:
            hour += 12
        if meridiem == "am" and hour == 12:
            hour = 0
        current_time = time(hour, minute)
    return datetime.combine(parsed_date, current_time, tzinfo=SINGAPORE)


def _parse_singapore_date(value: str, year: int) -> date | None:
    match = re.search(r"\b([A-Z][a-z]{2})\s+(\d{1,2})\b", value)
    if not match or match.group(1) not in MONTHS:
        return None
    try:
        return date(year, MONTHS[match.group(1)], int(match.group(2)))
    except ValueError:
        return None


def _pv_rows(body: bytes) -> list[dict[str, str | int | None]]:
    page = soup(body)
    table = page.select_one("table")
    if table is None:
        raise ValueError("PV table not found: https://sgschooling.com/pv")

    rows: list[dict[str, str | int | None]] = []
    for row in table.select("tr")[1:]:
        cells = row.select("th,td")
        if len(cells) < 3:
            continue
        name = cells[0].get_text(" ", strip=True)
        area = cells[1].get_text(" ", strip=True)
        details = cells[2].get_text(" ", strip=True).replace("🔗", "").strip()
        if not name or not area:
            continue
        hours = re.search(r"(\d+)\s*h\b", details, re.IGNORECASE)
        rows.append({
            "name": name,
            "area": area,
            "details": details,
            "service_hours": int(hours.group(1)) if hours else None,
        })
    return rows


def collect_sgschooling_pv(db: Database, fetcher: Fetcher) -> int:
    url = "https://sgschooling.com/pv"
    document = fetcher.get(url)
    rows = _pv_rows(document.body)
    if not rows:
        raise ValueError(f"PV table contains no rows: {url}")

    written = 0
    for row in rows:
        institution_id = db.institution(str(row["name"]), "primary", "sgschooling")
        db.conn.execute(
            """INSERT INTO p1_parent_volunteers
               (institution_id, area, details, service_hours, source_document_id)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT (institution_id, source_document_id) DO UPDATE SET
                 area = EXCLUDED.area,
                 details = EXCLUDED.details,
                 service_hours = EXCLUDED.service_hours""",
            (institution_id, row["area"], row["details"], row["service_hours"], document.id),
        )
        written += 1
    return written


def _at(values: list[str] | None, index: int) -> str | None:
    return values[index] if values and index < len(values) else None


def collect_sgschooling_cutoffs(db: Database, fetcher: Fetcher) -> int:
    return _collect_cutoff_page(db, fetcher, "secondary") + _collect_cutoff_page(db, fetcher, "jc")


def _collect_cutoff_page(db: Database, fetcher: Fetcher, stage: str) -> int:
    url = f"https://sgschooling.com/{stage}/cop/"
    document = fetcher.get(url)
    page = soup(document.body)
    title = page.title.get_text(" ", strip=True) if page.title else ""
    match = re.search(r"20\d{2}", title)
    if not match:
        raise ValueError(f"cut-off year not found in title: {title}")
    year = match.group()
    table = page.select_one("table")
    if table is None:
        raise ValueError(f"cut-off table not found: {url}")
    headers = [x.get_text(" ", strip=True) for x in table.select_one("tr").select("th,td")]
    written = 0
    for row in table.select("tr")[1:]:
        cells = row.select("th,td")
        if len(cells) < 3:
            continue
        school_lines = cell_lines(cells[1])
        name = school_lines[0]
        has_affiliated = len(school_lines) > 1
        institution_id = db.institution(name, stage, "sgschooling")
        for index, cell in enumerate(cells[2:], start=2):
            stream = headers[index]
            lines = cell_lines(cell)
            if has_affiliated and len(lines) == 1:
                lines.append("-")
            for line_index, raw in enumerate(lines):
                score = integer(raw)
                if score is None:
                    continue
                affiliation = "affiliated" if line_index == 1 else "non-affiliated"
                db.conn.execute(
                    """INSERT OR REPLACE INTO admission_cutoffs
                       (institution_id, academic_year, stage, programme, stream, affiliation,
                        score_system, score_high, raw_value, source_document_id)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (institution_id, year, stage, stream, stream,
                     affiliation if has_affiliated else "",
                     "PSLE_AL" if stage == "secondary" else "L1R5",
                     score, raw, document.id),
                )
                written += 1
    return written
