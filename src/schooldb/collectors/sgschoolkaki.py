from __future__ import annotations

import json
import re
from datetime import date, datetime
from html import unescape
from urllib.parse import urljoin, urlparse

from ..db import Database, normalize_name
from ..http import Fetcher
from ..parsers import integer, number, soup, table_rows


POLYTECHNIC_PAGES = (
    ("Nanyang Polytechnic", "nyp"),
    ("Ngee Ann Polytechnic", "np"),
    ("Republic Polytechnic", "rp"),
    ("Singapore Polytechnic", "sp"),
    ("Temasek Polytechnic", "tp"),
)


def collect_kaki_secondary(db: Database, fetcher: Fetcher) -> int:
    url = "https://sgschoolkaki.com/psle-trends"
    document = fetcher.get(url)
    table = _table(document.body, url)
    headers = [cell.get_text(" ", strip=True) for cell in table.select_one("tr").select("th,td")]
    year_columns = [(index, value) for index, value in enumerate(headers) if value.isdigit()]
    written = 0
    for row in table.select("tr")[1:]:
        cells = row.select("th,td")
        if len(cells) < 3:
            continue
        name_node = cells[0].select_one("span.font-bold")
        name = name_node.get_text(" ", strip=True) if name_node else cells[0].get_text(" ", strip=True)
        programme = cells[1].get_text(" ", strip=True)
        institution_id = db.institution(name, "secondary", "sgschoolkaki")
        for index, year in year_columns:
            raw = cells[index].get_text(" ", strip=True)
            value = number(raw)
            if value is None:
                continue
            db.conn.execute(
                """INSERT OR REPLACE INTO admission_cutoffs
                   (institution_id, academic_year, stage, programme, stream, score_system,
                    score_high, raw_value, source_document_id)
                   VALUES (?, ?, 'secondary', ?, ?, 'PSLE_AL', ?, ?, ?)""",
                (institution_id, year, programme, programme, value, raw, document.id),
            )
            written += 1
    return written


def collect_kaki_jc(db: Database, fetcher: Fetcher) -> int:
    url = "https://sgschoolkaki.com/rankings/jc-historical"
    document = fetcher.get(url)
    table = _table(document.body, url)
    headers = [cell.get_text(" ", strip=True) for cell in table.select_one("tr").select("th,td")]
    year_columns = [(index, value) for index, value in enumerate(headers) if value.isdigit()]
    written = 0
    for row in table.select("tr")[1:]:
        cells = row.select("th,td")
        if len(cells) < 4:
            continue
        name_node = cells[1].select_one("span")
        name = name_node.get_text(" ", strip=True) if name_node else cells[1].get_text(" ", strip=True)
        stream_node = cells[2].select_one("span.hidden")
        stream = stream_node.get_text(" ", strip=True) if stream_node else cells[2].get_text(" ", strip=True)
        institution_id = db.institution(name, "jc", "sgschoolkaki")
        for index, year in year_columns:
            raw = cells[index].get_text(" ", strip=True)
            value = number(raw)
            if value is None:
                continue
            db.conn.execute(
                """INSERT OR REPLACE INTO admission_cutoffs
                   (institution_id, academic_year, stage, programme, stream, score_system,
                    score_high, raw_value, source_document_id)
                   VALUES (?, ?, 'jc', ?, ?, 'L1R5', ?, ?, ?)""",
                (institution_id, year, stream, stream, value, raw, document.id),
            )
            written += 1
    return written


def collect_kaki_universities(db: Database, fetcher: Fetcher) -> int:
    written = 0
    for university in ("NUS", "NTU", "SMU"):
        url = f"https://sgschoolkaki.com/{university.lower()}-igp-historical"
        document = fetcher.get(url)
        table = _table(document.body, url)
        rows = table.select("tr")
        year_headers = [cell.get_text(" ", strip=True) for cell in rows[0].select("th,td")][3:]
        institution_id = db.institution(university, "university", "sgschoolkaki")
        for row in rows[2:]:
            cells = [cell.get_text(" ", strip=True) for cell in row.select("th,td")]
            if len(cells) < 8:
                continue
            course, faculty = cells[1], cells[2]
            values = cells[3:]
            for offset, academic_year in enumerate(year_headers):
                chunk = values[offset * 5:(offset + 1) * 5]
                if len(chunk) != 5 or all(value in {"", "-", "—"} for value in chunk):
                    continue
                grade, rp90, rp70, gpa, intake = chunk
                db.conn.execute(
                    """INSERT OR REPLACE INTO admission_cutoffs
                       (institution_id, academic_year, stage, programme, stream, score_system,
                        score_low, score_high, grade_profile, gpa, intake, raw_value,
                        source_document_id)
                       VALUES (?, ?, 'university', ?, ?, 'IGP_10TH_PERCENTILE', ?, ?, ?, ?, ?, ?, ?)""",
                    (institution_id, academic_year, course, faculty, number(rp90), number(rp70),
                     None if grade in {"", "-", "—"} else grade, number(gpa), integer(intake),
                     json.dumps({"grade": grade, "rp90": rp90, "rp70": rp70,
                                 "gpa": gpa, "intake": intake}, ensure_ascii=False), document.id),
                )
                written += 1
    return written


def _polytechnic_rows(body: bytes, academic_year: str) -> list[dict[str, object]]:
    table = soup(body).select_one("table")
    if table is None:
        raise ValueError("polytechnic cutoff table not found")
    rows: list[dict[str, object]] = []
    for row in table.select("tr")[1:]:
        cells = [cell.get_text(" ", strip=True) for cell in row.select("th,td")]
        if len(cells) < 5:
            continue
        course_match = re.search(r"\s+([A-Z]\d{2,3})$", cells[1])
        if course_match is None:
            continue
        aggregate = cells[4]
        numbers = [float(value) for value in re.findall(r"\d+(?:\.\d+)?", aggregate)]
        if not numbers:
            continue
        low, high = (numbers[-2], numbers[-1]) if len(numbers) >= 2 else (numbers[0], numbers[0])
        rows.append({
            "academic_year": academic_year,
            "course_code": course_match.group(1),
            "course_name": cells[1][:course_match.start()].strip(),
            "field_of_study": cells[2],
            "aggregate_type": cells[3],
            "score_low": low,
            "score_high": high,
            "raw_value": aggregate,
        })
    return rows


def collect_kaki_polytechnics(db: Database, fetcher: Fetcher) -> int:
    written = 0
    academic_year = "2026"
    for name, slug in POLYTECHNIC_PAGES:
        url = f"https://sgschoolkaki.com/polytechnics/{slug}-cop-{academic_year}"
        document = fetcher.get(url)
        institution_id = db.institution(name, "polytechnic", "sgschoolkaki")
        for item in _polytechnic_rows(document.body, academic_year):
            programme = f"{item['course_code']} {item['course_name']}"
            raw_value = json.dumps({
                "aggregate": item["raw_value"],
                "aggregate_type": item["aggregate_type"],
                "course_code": item["course_code"],
            }, ensure_ascii=False)
            db.conn.execute(
                """INSERT INTO admission_cutoffs
                   (institution_id, academic_year, stage, programme, stream, affiliation, score_system,
                    score_low, score_high, raw_value, source_document_id)
                   VALUES (?, ?, 'polytechnic', ?, ?, '', 'ELR2B2', ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, item["academic_year"], programme, item["field_of_study"],
                 item["score_low"], item["score_high"], raw_value, document.id),
            )
            written += 1
        db.conn.commit()
    return written


def _table(body: bytes, url: str):
    table = soup(body).select_one("table")
    if table is None:
        raise ValueError(f"table not found: {url}")
    return table


PRESCHOOL_CENTRES_API = "https://sgschoolkaki.com/api/preschools/centres"
PRESCHOOL_SUBSIDY_URL = "https://sgschoolkaki.com/preschools/childcare-subsidy-calculator"
PRESCHOOL_DETAIL_BASE = "https://sgschoolkaki.com"
PRESCHOOL_FEE_YEAR = 2026

KAKI_SITEMAP_URL = "https://sgschoolkaki.com/sitemap.xml"
KAKI_RANKING_FALLBACK_URLS = (
    "https://sgschoolkaki.com/rankings/secondary-schools-2025",
    "https://sgschoolkaki.com/rankings/secondary-schools-2026",
    "https://sgschoolkaki.com/rankings/junior-colleges-2025",
    "https://sgschoolkaki.com/rankings/junior-colleges-2026",
    "https://sgschoolkaki.com/rankings/jc-cop-comparison-2025-2026",
    "https://sgschoolkaki.com/rankings/jc-historical",
)
KAKI_STATISTICS_FALLBACK_URLS = (
    "https://sgschoolkaki.com/statistics/primary-school-enrollment",
    "https://sgschoolkaki.com/statistics/secondary-school-enrollment",
    "https://sgschoolkaki.com/statistics/preschool-enrollment",
    "https://sgschoolkaki.com/statistics/enrollment-trends",
    "https://sgschoolkaki.com/statistics/schools-by-region",
    "https://sgschoolkaki.com/statistics/post-secondary-pathways",
    "https://sgschoolkaki.com/statistics/polytechnic-vs-jc",
    "https://sgschoolkaki.com/statistics/government-education-budget",
    "https://sgschoolkaki.com/statistics/fresh-graduate-salary",
    "https://sgschoolkaki.com/statistics/university-graduates",
)
_JC_AREA_SUFFIXES = tuple(sorted({
    "Ang Mo Kio", "Bedok", "Bishan", "Bukit Batok", "Bukit Timah", "Choa Chu Kang",
    "Jurong West", "Kallang", "Marine Parade", "Novena", "Pasir Ris", "Potong Pasir",
    "Queenstown", "Serangoon", "Yishun",
}, key=len, reverse=True))

_VACANCY_PROGRAMMES = {
    "infant": "Infant Care",
    "pg": "Playgroup",
    "n1": "Nursery 1",
    "n2": "Nursery 2",
    "k1": "K1",
    "k2": "K2",
}


def _preschool_centres(body: bytes) -> list[dict[str, object]]:
    """Decode the public SGSchoolKaki centre index API.

    The endpoint is intentionally parsed as a small, validated contract rather
    than relying on the directory's client-side map. This keeps the collector
    complete when pagination or the visible list changes.
    """
    try:
        payload = json.loads(body)
    except json.JSONDecodeError as exc:
        raise ValueError("SGSchoolKaki preschool API did not return JSON") from exc
    centres = payload.get("centres") if isinstance(payload, dict) else None
    if not isinstance(centres, list):
        raise ValueError("SGSchoolKaki preschool API response has no centres list")
    return [item for item in centres if isinstance(item, dict) and item.get("centreName")]


def _preschool_name(item: dict[str, object]) -> str:
    name = str(item.get("centreName") or "").strip()
    code = str(item.get("ecdaCentreCode") or "").strip()
    return f"{name} ({code})" if not name and code else name


def _preschool_source_key(item: dict[str, object]) -> str:
    return str(item.get("id") or item.get("ecdaCentreCode") or item.get("detailUrl") or _preschool_name(item))


def _json(value: object, default: object) -> str:
    return json.dumps(value if value is not None else default, ensure_ascii=False)


def _preschool_institution(db: Database, item: dict[str, object]) -> int:
    display_name = _preschool_name(item)
    source_key = _preschool_source_key(item)
    source_id = db.source_id("sgschoolkaki")
    existing = db.conn.execute(
        """SELECT i.id FROM institutions i
           WHERE i.normalized_name = ? AND i.level = 'preschool'""",
        (normalize_name(display_name),),
    ).fetchall()
    if existing:
        keyed = db.conn.execute(
            """SELECT institution_id FROM institution_aliases
               WHERE source_id = ? AND source_key = ?""",
            (source_id, source_key),
        ).fetchone()
        if keyed is None:
            occupied = db.conn.execute(
                """SELECT 1 FROM institution_aliases
                   WHERE institution_id = ? AND source_id = ? AND source_key IS DISTINCT FROM ?
                   LIMIT 1""",
                (int(existing[0][0]), source_id, source_key),
            ).fetchone()
            if occupied:
                suffix = str(item.get("postalCode") or "").strip() or source_key[-8:]
                candidate = f"{display_name} ({suffix})"
                if db.conn.execute(
                    "SELECT 1 FROM institutions WHERE normalized_name = ? AND level = 'preschool'",
                    (normalize_name(candidate),),
                ).fetchone():
                    candidate = f"{candidate} [{source_key[-8:]}]"
                display_name = candidate
    return db.institution(
        display_name,
        "preschool",
        "sgschoolkaki",
        source_key=source_key,
        moe_code=None,
    )


def _write_preschool_profile(db: Database, item: dict[str, object], document_id: int) -> tuple[int, int]:
    institution_id = _preschool_institution(db, item)
    db.conn.execute(
        """INSERT INTO preschool_profiles
           (institution_id, centre_name, centre_id, ecda_centre_code, scheme, scheme_label, operator, operator_slug,
            address, postal_code, planning_area, latitude, longitude, detail_url, programmes, care_types,
            hours_weekday, hours_saturday, extended_hours, spark_certified, food_offered, transport,
            second_languages, vacancy, source_document_id, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, now())
           ON CONFLICT (institution_id) DO UPDATE SET
             centre_name = EXCLUDED.centre_name,
             centre_id = EXCLUDED.centre_id,
             ecda_centre_code = EXCLUDED.ecda_centre_code,
             scheme = EXCLUDED.scheme,
             scheme_label = EXCLUDED.scheme_label,
             operator = EXCLUDED.operator,
             operator_slug = EXCLUDED.operator_slug,
             address = EXCLUDED.address,
             postal_code = EXCLUDED.postal_code,
             planning_area = EXCLUDED.planning_area,
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             detail_url = EXCLUDED.detail_url,
             programmes = EXCLUDED.programmes,
             care_types = EXCLUDED.care_types,
             hours_weekday = EXCLUDED.hours_weekday,
             hours_saturday = EXCLUDED.hours_saturday,
             extended_hours = EXCLUDED.extended_hours,
             spark_certified = EXCLUDED.spark_certified,
             food_offered = EXCLUDED.food_offered,
             transport = EXCLUDED.transport,
             second_languages = EXCLUDED.second_languages,
             vacancy = EXCLUDED.vacancy,
             source_document_id = EXCLUDED.source_document_id,
             updated_at = now()""",
        (
            institution_id,
            _preschool_name(item),
            str(item.get("id") or ""),
            str(item.get("ecdaCentreCode") or "") or None,
            str(item.get("scheme") or "unknown"),
            str(item.get("schemeLabel") or ""),
            str(item.get("operator") or ""),
            str(item.get("operatorSlug") or ""),
            str(item.get("address") or ""),
            str(item.get("postalCode") or ""),
            str(item.get("areaName") or ""),
            number(str(item.get("lat"))) if item.get("lat") is not None else None,
            number(str(item.get("lng"))) if item.get("lng") is not None else None,
            urljoin(PRESCHOOL_DETAIL_BASE, str(item.get("detailUrl") or "")) or None,
            _json(item.get("programmes"), []),
            _json(item.get("careTypes"), []),
            str(item.get("hoursWeekday") or "") or None,
            str(item.get("hoursSaturday") or "") or None,
            item.get("extendedHours"),
            item.get("sparkCertified"),
            str(item.get("foodOffered") or "") or None,
            item.get("transport"),
            str(item.get("secondLanguages") or "") or None,
            _json(item.get("vacancy"), {}),
            document_id,
        ),
    )

    written = 1
    programmes = item.get("programmes")
    if isinstance(programmes, list):
        for programme in programmes:
            value = str(programme).strip()
            if not value:
                continue
            db.conn.execute(
                """INSERT INTO preschool_programmes
                   (institution_id, programme, source_document_id)
                   VALUES (?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, value, document_id),
            )
            written += 1

    minimum = item.get("monthlyFeeFromSc")
    if minimum is not None:
        db.conn.execute(
            """INSERT INTO preschool_fees
               (institution_id, fee_year, fee_scope, citizenship, amount_type, monthly_amount,
                raw_value, source_document_id)
               VALUES (?, ?, 'directory_minimum', 'sc', 'minimum_published', ?, ?, ?)
               ON CONFLICT DO NOTHING""",
            (institution_id, PRESCHOOL_FEE_YEAR, number(str(minimum)), str(minimum), document_id),
        )
        written += 1

    vacancy = item.get("vacancy")
    if isinstance(vacancy, dict):
        for key, status in vacancy.items():
            programme = _VACANCY_PROGRAMMES.get(str(key), str(key))
            if status is None or str(status).strip() in {"", "Not Applicable"}:
                continue
            db.conn.execute(
                """INSERT INTO preschool_vacancies
                   (institution_id, programme, status, source_document_id)
                   VALUES (?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, programme, str(status).strip(), document_id),
            )
            written += 1
    return institution_id, written


def _fee_session(value: str) -> str:
    lowered = value.lower()
    if "full day" in lowered:
        return "full_day"
    if "half day am" in lowered:
        return "half_day_am"
    if "half day pm" in lowered:
        return "half_day_pm"
    if "session 1" in lowered:
        return "session_1"
    return ""


def _fee_programme(value: str) -> str:
    return re.sub(r"\s*\([^)]*\)", "", value).strip()


def _detail_fee_rows(body: bytes) -> list[dict[str, object]]:
    page = soup(body)
    result: list[dict[str, object]] = []
    for table in page.select("table"):
        rows = list(table_rows(table))
        if len(rows) < 2:
            continue
        header_index = next(
            (index for index, row in enumerate(rows[:3])
             if any("sc" == cell.lower() or "sc after subsidy" in cell.lower() for cell in row)),
            None,
        )
        if header_index is None:
            continue
        headers = [cell.lower() for cell in rows[header_index]]
        columns: dict[int, str] = {}
        for index, header in enumerate(headers):
            if "sc after subsidy" in header:
                columns[index] = "after_subsidy"
            elif header in {"sc", "sc / mo", "sc/mo"}:
                columns[index] = "gross"
            elif header in {"pr", "pr / mo", "pr/mo"}:
                columns[index] = "gross_pr"
            elif "foreigner" in header or header in {"fr", "fr / mo", "fr/mo"}:
                columns[index] = "gross_foreigner"
        if not columns:
            continue
        heading = table.find_previous(
            lambda node: getattr(node, "name", None) in {"h2", "h3", "h4"}
            and "monthly fee" in node.get_text(" ", strip=True).lower()
        )
        heading_text = heading.get_text(" ", strip=True) if heading else ""
        session = _fee_session(heading_text)
        gst_included = None if "gst" not in heading_text.lower() else "before gst" not in heading_text.lower()
        for row in rows[header_index + 1:]:
            if not row:
                continue
            programme = _fee_programme(row[0])
            if not programme or programme.lower() in {"level", "programme"}:
                continue
            for index, amount_type in columns.items():
                if index >= len(row):
                    continue
                amount = number(row[index])
                if amount is None:
                    continue
                citizenship = "sc"
                if amount_type == "gross_pr":
                    citizenship = "pr"
                    amount_type = "gross"
                elif amount_type == "gross_foreigner":
                    citizenship = "foreigner"
                    amount_type = "gross"
                result.append({
                    "fee_year": PRESCHOOL_FEE_YEAR,
                    "fee_scope": "programme",
                    "programme": programme,
                    "session": session,
                    "citizenship": citizenship,
                    "amount_type": amount_type,
                    "monthly_amount": amount,
                    "gst_included": gst_included,
                    "raw_value": row[index],
                })
    return result


def _detail_charge_rows(body: bytes) -> list[dict[str, object]]:
    text = soup(body).get_text("\n", strip=True)
    labels = (
        ("registration", "registration fee"),
        ("deposit", "deposit"),
        ("uniform", "uniform"),
        ("materials", "material"),
        ("insurance", "insurance"),
    )
    result: list[dict[str, object]] = []
    for line in text.splitlines():
        lowered = line.lower()
        charge_type, marker = next(((kind, marker) for kind, marker in labels if marker in lowered), (None, None))
        if charge_type is None:
            continue
        money = re.search(r"\$\s*([0-9][\d,]*(?:\.\d+)?)", line)
        amount = float(money.group(1).replace(",", "")) if money else number(line)
        if amount is None:
            continue
        frequency = "once"
        if "annual" in lowered or "year" in lowered:
            frequency = "annual"
        elif "monthly" in lowered:
            frequency = "monthly"
        result.append({
            "fee_year": PRESCHOOL_FEE_YEAR,
            "charge_type": charge_type,
            "amount": amount,
            "frequency": frequency,
            "required": False if "optional" in lowered else None,
            "description": line,
        })
    unique: dict[tuple[str, str], dict[str, object]] = {}
    for row in result:
        unique[(str(row["charge_type"]), str(row["frequency"]))] = row
    return list(unique.values())


def _income_bounds(value: str) -> tuple[float | None, float | None]:
    numbers = [float(item.replace(",", "")) for item in re.findall(r"\d[\d,]*(?:\.\d+)?", value)]
    if not numbers:
        return None, None
    lowered = value.lower()
    if "above" in lowered or "over" in lowered:
        return numbers[0], None
    if len(numbers) == 1 or "below" in lowered or "under" in lowered:
        return None, numbers[0]
    return numbers[0], numbers[1]


def _subsidy_rates(body: bytes) -> list[dict[str, object]]:
    """Extract income-tier subsidy rates from the calculator's comparison table."""
    page = soup(body)
    effective_from = date(2025, 11, 18)
    text = page.get_text(" ", strip=True)
    effective = re.search(r"(?:effective|published)[^0-9]{0,20}(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})", text, re.I)
    if effective:
        for fmt in ("%d %B %Y", "%d %b %Y"):
            try:
                effective_from = datetime.strptime(effective.group(1), fmt).date()
                break
            except ValueError:
                continue

    result: list[dict[str, object]] = []
    for table in page.select("table"):
        rows = list(table_rows(table))
        if len(rows) < 2:
            continue
        headers = [cell.lower() for cell in rows[0]]
        if not any("income" in header for header in headers):
            continue
        service_columns: dict[int, tuple[str, str]] = {}
        for index, header in enumerate(headers):
            service = "infant_care" if "infant" in header else "childcare" if "child" in header else None
            if service is None:
                continue
            eligibility = "non_working" if "non" in header and "work" in header else "working_mother"
            service_columns[index] = (service, eligibility)
        for row in rows[1:]:
            if not row:
                continue
            lower, upper = _income_bounds(row[0])
            for index, (service, eligibility) in service_columns.items():
                if index >= len(row):
                    continue
                amount = number(row[index])
                if amount is None:
                    continue
                result.append({
                    "effective_from": effective_from,
                    "service_type": service,
                    "eligibility": eligibility,
                    "income_min": lower,
                    "income_max": upper,
                    "basic_amount": None,
                    "additional_amount": amount,
                    "raw_value": " | ".join(row),
                })
    return result


def _write_detail_rows(db: Database, institution_id: int, document_id: int, body: bytes) -> int:
    written = 0
    for row in _detail_fee_rows(body):
        db.conn.execute(
            """INSERT INTO preschool_fees
               (institution_id, fee_year, fee_scope, programme, session, citizenship, amount_type,
                monthly_amount, gst_included, raw_value, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING""",
            (institution_id, row["fee_year"], row["fee_scope"], row["programme"], row["session"],
             row["citizenship"], row["amount_type"], row["monthly_amount"], row["gst_included"],
             row["raw_value"], document_id),
        )
        written += 1
    for row in _detail_charge_rows(body):
        db.conn.execute(
            """INSERT INTO preschool_charges
               (institution_id, fee_year, charge_type, amount, frequency, required, description, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING""",
            (institution_id, row["fee_year"], row["charge_type"], row["amount"], row["frequency"],
             row["required"], row["description"], document_id),
        )
        written += 1
    return written


def collect_kaki_preschool_fees(
    db: Database,
    fetcher: Fetcher,
    include_details: bool = False,
    detail_limit: int | None = None,
) -> int:
    """Collect all SGSchoolKaki preschool centre summaries and price signals.

    The centre API is the authoritative completeness boundary (1,902 centres
    at the time of writing). Detail pages are optional because SGSchoolKaki
    may protect high-volume HTML requests with a browser challenge; when
    enabled, a blocked detail page is skipped while the complete API snapshot
    remains stored.
    """
    api_document = fetcher.get(PRESCHOOL_CENTRES_API)
    centres = _preschool_centres(api_document.body)
    written = 0
    detail_count = 0
    for item in centres:
        institution_id, count = _write_preschool_profile(db, item, api_document.id)
        written += count
        if not include_details or detail_limit is not None and detail_count >= detail_limit:
            continue
        detail_url = str(item.get("detailUrl") or "").strip()
        if not detail_url:
            continue
        detail_count += 1
        try:
            detail_document = fetcher.get(urljoin(PRESCHOOL_DETAIL_BASE, detail_url))
        except Exception:
            continue
        written += _write_detail_rows(db, institution_id, detail_document.id, detail_document.body)

    try:
        subsidy_document = fetcher.get(PRESCHOOL_SUBSIDY_URL)
    except Exception:
        subsidy_document = None
    if subsidy_document is not None:
        for row in _subsidy_rates(subsidy_document.body):
            db.conn.execute(
                """INSERT INTO preschool_subsidy_rates
                   (effective_from, service_type, eligibility, income_min, income_max,
                    basic_amount, additional_amount, raw_value, source_document_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (row["effective_from"], row["service_type"], row["eligibility"], row["income_min"],
                 row["income_max"], row["basic_amount"], row["additional_amount"], row["raw_value"],
                 subsidy_document.id),
            )
            written += 1
    return written


def _sitemap_urls(body: bytes) -> list[str]:
    """Return public SGSchoolKaki URLs from the XML sitemap."""
    text = body.decode("utf-8", errors="replace")
    urls = [
        unescape(value).strip().rstrip("/")
        for value in re.findall(r"<loc>\s*(https://sgschoolkaki\.com/[^<]+?)\s*</loc>", text, re.I)
    ]
    return list(dict.fromkeys(urls))


def _page_year(url: str, default: int | None = None) -> int | None:
    years = [int(value) for value in re.findall(r"(?<!\d)(20\d{2})(?!\d)", url)]
    return years[-1] if years else default


def _stat_number(value: object) -> float | None:
    """Parse a number while preserving thousands separators in displayed values."""
    if value is None:
        return None
    text = str(value).strip()
    if text.lower() in {"", "-", "—", "n/a", "na"}:
        return None
    match = re.search(r"-?\d[\d,]*(?:\.\d+)?", text)
    if not match:
        return None
    return float(match.group().replace(",", ""))


def _metric_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_") or "metric"


def _clean_rank_name(cell, *, level: str) -> str:
    link = cell.select_one("a")
    if link is not None:
        value = link.get_text(" ", strip=True)
    else:
        value = cell.get_text(" ", strip=True)
        value = re.sub(r"^(?:IP|SAP|IB)\s+", "", value, flags=re.I)
        value = re.sub(r"\s+Affiliated\s*\(Show\)\s*$", "", value, flags=re.I)
        if level == "secondary":
            value = re.sub(r"\s+(?:Primary|Secondary)\s*$", "", value, flags=re.I)
        elif value:
            for area in _JC_AREA_SUFFIXES:
                suffix = f" {area}"
                if value.endswith(suffix):
                    value = value[:-len(suffix)]
                    break
    return re.sub(r"\s+", " ", value).strip()


def _rank_institution(db: Database, name: str, level: str, ranking_slug: str) -> int:
    """Resolve short names used by ranking pages before creating a new row."""
    normalized = normalize_name(name)
    row = db.conn.execute(
        "SELECT id FROM institutions WHERE normalized_name = ? AND level = ?",
        (normalized, level),
    ).fetchone()
    if row is None:
        candidates = db.conn.execute(
            """SELECT id, normalized_name FROM institutions
               WHERE level = ? AND (normalized_name LIKE ? OR ? LIKE normalized_name || ' ' || CHR(37))""",
            (level, f"{normalized} %", normalized),
        ).fetchall()
        raw_tokens = set(normalized.split())
        candidates = [
            candidate for candidate in candidates
            if "independent" not in set(str(candidate[1]).split()) - raw_tokens
        ]
        if len(candidates) == 1:
            row = candidates[0]
    source_id = db.source_id("sgschoolkaki")
    source_key = f"{ranking_slug}:{name}"
    if row is not None:
        institution_id = int(row[0])
        db.conn.execute(
            """INSERT INTO institution_aliases(institution_id, source_id, alias, source_key)
               VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING""",
            (institution_id, source_id, name, source_key),
        )
        return institution_id
    return db.institution(name, level, "sgschoolkaki", source_key=source_key)


def _ranking_years(headers: list[str]) -> list[tuple[int, int]]:
    return [
        (index, int(value))
        for index, value in enumerate(headers)
        if re.fullmatch(r"20\d{2}", value)
    ]


def _ranking_rows(body: bytes, url: str) -> list[dict[str, object]]:
    """Parse SGSchoolKaki's current and historical ranking tables.

    The source has three table shapes: current secondary/JC tables with a rank
    column, a JC comparison table with two year columns, and a historical JC
    table with one stream and many year columns. Returning a common row shape
    lets the writer retain every displayed COP without treating it as a single
    score.
    """
    page = soup(body)
    root = page.select_one("main") or page
    slug = urlparse(url).path.strip("/").split("/")[-1]
    level = "secondary" if "secondary" in url else "jc"
    default_year = _page_year(url)
    result: list[dict[str, object]] = []
    for table_index, table in enumerate(root.select("table")):
        rows = list(table.select("tr"))
        if not rows:
            continue
        headers = [cell.get_text(" ", strip=True) for cell in rows[0].select("th,td")]
        normalized_headers = [re.sub(r"[^a-z0-9]+", "", value.lower()) for value in headers]
        if "school" not in normalized_headers and not any("school" in value for value in normalized_headers):
            continue
        school_index = next((i for i, value in enumerate(normalized_headers) if "school" in value), 1)
        stream_index = next((i for i, value in enumerate(normalized_headers) if value in {"stream", "subject"}), None)
        year_columns = _ranking_years(headers)
        has_rank = normalized_headers[0] in {"rank", "#"} or normalized_headers[0].startswith("rank")

        for row_index, row in enumerate(rows[1:], start=1):
            cells = row.select("th,td")
            values = [cell.get_text(" ", strip=True) for cell in cells]
            if len(values) <= school_index:
                continue
            name = _clean_rank_name(cells[school_index], level=level)
            if not name or name.lower() in {"school", "school name"}:
                continue
            rank = integer(values[0]) if has_rank else row_index
            area = ""
            if "area" in normalized_headers:
                area = values[normalized_headers.index("area")] if normalized_headers.index("area") < len(values) else ""

            if year_columns and "change" in normalized_headers and stream_index is not None:
                stream = values[stream_index] if stream_index < len(values) else "overall"
                for index, year in year_columns:
                    if index >= len(values):
                        continue
                    raw = values[index]
                    if _stat_number(raw) is None:
                        continue
                    result.append({
                        "name": name, "level": level, "ranking_year": year,
                        "ranking_category": "jc_cop_comparison", "rank": None,
                        "metric": f"cop_{_metric_key(stream)}", "metric_value": _stat_number(raw),
                        "metric_text": raw, "scope": area,
                    })
                continue

            if year_columns and (stream_index is not None or "historical" in slug):
                stream = values[stream_index] if stream_index is not None and stream_index < len(values) else "overall"
                stream = re.sub(r"\s+(?:Sci|Arts|IB)$", "", stream, flags=re.I).strip() or "overall"
                for index, year in year_columns:
                    if index >= len(values):
                        continue
                    raw = values[index]
                    if _stat_number(raw) is None:
                        continue
                    result.append({
                        "name": name, "level": level, "ranking_year": year,
                        "ranking_category": "jc_cop_historical", "rank": rank,
                        "metric": f"cop_{_metric_key(stream)}", "metric_value": _stat_number(raw),
                        "metric_text": raw, "scope": area,
                    })
                continue

            for index, header in enumerate(headers):
                if index <= school_index or index >= len(values):
                    continue
                metric_header = re.sub(r"[^a-z0-9]+", "_", header.lower()).strip("_")
                if not metric_header or metric_header in {"type", "area", "save", "change"}:
                    continue
                raw = values[index]
                if _stat_number(raw) is None:
                    continue
                metric = metric_header
                if metric_header == "cop" and stream_index is not None and stream_index < len(values):
                    metric = f"cop_{_metric_key(values[stream_index])}"
                result.append({
                    "name": name, "level": level, "ranking_year": default_year,
                    "ranking_category": "secondary_psle_cop" if level == "secondary" else "jc_cop",
                    "rank": rank, "metric": metric, "metric_value": _stat_number(raw),
                    "metric_text": raw, "scope": area,
                })
    return result


def _jsonld_datasets(root) -> list[dict[str, object]]:
    datasets: list[dict[str, object]] = []
    for node in root.select('script[type="application/ld+json"]'):
        raw = node.string or node.get_text()
        if not raw:
            continue
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            continue
        candidates = payload if isinstance(payload, list) else [payload]
        for item in candidates:
            if not isinstance(item, dict):
                continue
            item_type = item.get("@type")
            if item_type == "Dataset" or item_type == ["Dataset"]:
                datasets.append(item)
    return datasets


def _statistics_rows(body: bytes, url: str) -> list[dict[str, object]]:
    page = soup(body)
    root = page.select_one("main") or page
    slug = urlparse(url).path.strip("/") or "statistics"
    slug = slug.removeprefix("statistics/")
    page_year = _page_year(url)
    result: list[dict[str, object]] = []

    for dataset in _jsonld_datasets(root):
        coverage = str(dataset.get("temporalCoverage") or "")
        coverage_years = [int(value) for value in re.findall(r"20\d{2}", coverage)]
        default_year = coverage_years[-1] if coverage_years else page_year
        distribution = dataset.get("distribution")
        source_dataset = ""
        if isinstance(distribution, dict):
            source_dataset = str(distribution.get("contentUrl") or "")
        variables = dataset.get("variableMeasured") or []
        if isinstance(variables, dict):
            variables = [variables]
        for variable in variables:
            if not isinstance(variable, dict):
                continue
            metric = str(variable.get("name") or "").strip()
            value_text = str(variable.get("value") or "").strip()
            if not metric or not value_text:
                continue
            result.append({
                "statistic_year": _page_year(metric, default_year),
                "category": "dataset",
                "metric": metric,
                "value_numeric": _stat_number(value_text),
                "value_text": value_text,
                "unit": str(variable.get("unitText") or ""),
                "scope": "",
                "source_dataset": source_dataset,
            })

    for table in root.select("table"):
        rows = [
            [cell.get_text(" ", strip=True) for cell in row.select("th,td")]
            for row in table.select("tr")
        ]
        if len(rows) < 2:
            continue
        headers = rows[0]
        for values in rows[1:]:
            if not values:
                continue
            label = values[0]
            for index, value_text in enumerate(values[1:], start=1):
                value_numeric = _stat_number(value_text)
                if value_numeric is None:
                    continue
                header = headers[index] if index < len(headers) else ""
                year = _page_year(header, page_year)
                metric = f"{label} ({header})" if header else label
                result.append({
                    "statistic_year": year, "category": "table", "metric": metric,
                    "value_numeric": value_numeric, "value_text": value_text,
                    "unit": "", "scope": "", "source_dataset": "",
                })

    # Many SGSchoolKaki statistic pages expose headline cards as labelled list
    # items rather than tables. Capture those labels while ignoring navigation.
    for item in root.select("li"):
        value_text = item.get_text(" ", strip=True)
        if len(value_text) > 180 or ":" not in value_text:
            continue
        label, displayed = (part.strip() for part in value_text.split(":", 1))
        label = label.lstrip("•·- ").strip()
        if _metric_key(label) in {
            "table_id", "metric", "last_updated", "source", "provider", "coverage",
            "survey_timing", "data_source", "source_dataset",
        }:
            continue
        value_numeric = _stat_number(displayed)
        if value_numeric is None or len(label) < 2:
            continue
        result.append({
            "statistic_year": _page_year(label, page_year), "category": "labelled",
            "metric": label, "value_numeric": value_numeric, "value_text": displayed,
            "unit": "", "scope": "", "source_dataset": "",
        })
    return result


def _statistics_and_ranking_urls(fetcher: Fetcher) -> tuple[list[str], list[str], int | None]:
    try:
        document = fetcher.get(KAKI_SITEMAP_URL)
        urls = _sitemap_urls(document.body)
    except Exception:
        urls = []
    ranking_urls = [url for url in urls if "/rankings/" in url]
    statistic_urls = [
        url for url in urls
        if url.rstrip("/").endswith("/statistics") or "/statistics/" in url
    ]
    if not ranking_urls:
        ranking_urls = list(KAKI_RANKING_FALLBACK_URLS)
    if not statistic_urls:
        statistic_urls = list(KAKI_STATISTICS_FALLBACK_URLS)
    ranking_urls = list(dict.fromkeys(ranking_urls))
    statistic_urls = list(dict.fromkeys(statistic_urls))
    return ranking_urls, statistic_urls, document.id if 'document' in locals() else None


def collect_kaki_statistics_rankings(db: Database, fetcher: Fetcher) -> int:
    """Collect SGSchoolKaki ranking tables and published education statistics."""
    ranking_urls, statistic_urls, _ = _statistics_and_ranking_urls(fetcher)
    written = 0
    for url in ranking_urls:
        try:
            document = fetcher.get(url)
        except Exception:
            continue
        slug = urlparse(url).path.strip("/").replace("/", "-")
        for row in _ranking_rows(document.body, url):
            institution_id = _rank_institution(db, str(row["name"]), str(row["level"]), slug)
            db.conn.execute(
                """INSERT INTO institution_rankings
                   (institution_id, ranking_year, ranking_slug, ranking_category, rank, metric,
                    metric_value, metric_text, scope, source_document_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (institution_id, row["ranking_year"], slug, row["ranking_category"], row["rank"],
                 row["metric"], row["metric_value"], row["metric_text"], row["scope"], document.id),
            )
            written += 1

    for url in statistic_urls:
        try:
            document = fetcher.get(url)
        except Exception:
            continue
        slug = urlparse(url).path.strip("/")
        for row in _statistics_rows(document.body, url):
            db.conn.execute(
                """INSERT INTO education_statistics
                   (statistic_slug, statistic_year, category, metric, value_numeric, value_text,
                    unit, scope, source_dataset, source_document_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (slug, row["statistic_year"], row["category"], row["metric"], row["value_numeric"],
                 row["value_text"], row["unit"], row["scope"], row["source_dataset"], document.id),
            )
            written += 1
    return written
