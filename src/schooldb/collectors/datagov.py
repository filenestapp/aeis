from __future__ import annotations

import json
import html
import os
from pathlib import Path

from ..db import Database
from ..http import Fetcher
from ..parsers import integer
from ..parsers import soup


DATASTORE_URL = "https://data.gov.sg/api/action/datastore_search"

INSTITUTION_DATASETS = (
    ("intake", "d_437e089ba21c5221b0d42e3b2636b7f0"),
    ("enrolment", "d_ec8a16e11a050f11880fb6d4a0e6f93f"),
    ("graduates", "d_06067a3d18f8a5779acfbf19c62cb656"),
)

COURSE_DATASETS = (
    ("polytechnic", "d_78a8224856234eafbbc44d3d3edacd19"),
    ("university", "d_6b264092cd066c55d8e2db9e68e7ffdb"),
)

PRIVATE_INSTITUTIONS_DATASET = "d_563451336616abdf5b2c36472c2afd8b"

INSTITUTION_COLUMNS = {
    "nus": ("NUS", "university"),
    "ntu": ("NTU", "university"),
    "smu": ("SMU", "university"),
    "sit": ("SIT", "university"),
    "sutd": ("SUTD", "university"),
    "suss": ("SUSS", "university"),
    "lasalle_diploma": ("LASALLE College of the Arts", "arts"),
    "lasalle_degree": ("LASALLE College of the Arts", "arts"),
    "nafa_diploma": ("Nanyang Academy of Fine Arts", "arts"),
    "nafa_degree": ("Nanyang Academy of Fine Arts", "arts"),
    "ite": ("Institute of Technical Education", "ite"),
    "singapore_polytechnic": ("Singapore Polytechnic", "polytechnic"),
    "ngee_ann_polytechnic": ("Ngee Ann Polytechnic", "polytechnic"),
    "temasek_polytechnic": ("Temasek Polytechnic", "polytechnic"),
    "nanyang_polytechnic": ("Nanyang Polytechnic", "polytechnic"),
    "republic_polytechnic": ("Republic Polytechnic", "polytechnic"),
}


def _records(body: bytes) -> list[dict[str, object]]:
    try:
        payload = json.loads(body)
        records = payload["result"]["records"]
    except (KeyError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError("data.gov.sg datastore response is not a record list") from exc
    if payload.get("success") is not True or not isinstance(records, list):
        raise ValueError("data.gov.sg datastore response is unsuccessful")
    return [record for record in records if isinstance(record, dict)]


def _value(raw: object) -> int | None:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return raw
    if isinstance(raw, float):
        return int(raw)
    return integer(str(raw))


def _datastore(fetcher: Fetcher, dataset_id: str):
    return fetcher.get(
        f"{DATASTORE_URL}?resource_id={dataset_id}&limit=1000",
        headers=_api_headers(),
    )


def _api_headers() -> dict[str, str]:
    key = os.getenv("DATA_GOV_API_KEY", "").strip()
    if not key:
        key_dir = Path("data/data.gov.key")
        candidates = sorted(key_dir.glob("*.txt")) if key_dir.is_dir() else []
        if candidates:
            key = candidates[0].read_text().strip()
    return {"x-api-key": key} if key else {}


def _save_institution_dataset(db: Database, document, metric: str, dataset_id: str) -> int:
    written = 0
    for record in _records(document.body):
        year = _value(record.get("year"))
        sex = str(record.get("sex") or "").strip()
        if year is None:
            continue
        for column, (name, level) in INSTITUTION_COLUMNS.items():
            value = _value(record.get(column))
            if value is None:
                continue
            institution_id = db.institution(name, level, "data-gov-sg", dataset_id)
            db.conn.execute(
                """INSERT INTO institution_statistics
                   (institution_id, academic_year, metric, sex, value, raw_value,
                    source_dataset, source_document_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT (institution_id, academic_year, metric, sex, source_dataset)
                   DO UPDATE SET value=EXCLUDED.value, raw_value=EXCLUDED.raw_value,
                                 source_document_id=EXCLUDED.source_document_id""",
                (institution_id, year, metric, sex, value, str(record.get(column)), dataset_id, document.id),
            )
            written += 1
    return written


def _save_course_dataset(db: Database, document, education_level: str, dataset_id: str) -> int:
    written = 0
    for record in _records(document.body):
        year = _value(record.get("year"))
        sex = str(record.get("sex") or "").strip()
        course = str(record.get("course") or "").strip()
        if year is None or not course:
            continue
        intake = _value(record.get("intake"))
        enrolment = _value(record.get("enrolment"))
        graduates = _value(record.get("graduates"))
        if intake is None and enrolment is None and graduates is None:
            continue
        db.conn.execute(
            """INSERT INTO education_course_statistics
               (education_level, academic_year, sex, course, intake, enrolment,
                graduates, source_dataset, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT (education_level, academic_year, sex, course, source_dataset)
               DO UPDATE SET intake=EXCLUDED.intake, enrolment=EXCLUDED.enrolment,
                             graduates=EXCLUDED.graduates,
                             source_document_id=EXCLUDED.source_document_id""",
            (education_level, year, sex, course, intake, enrolment, graduates,
             dataset_id, document.id),
        )
        written += 1
    return written


def collect_datagov_postsecondary(db: Database, fetcher: Fetcher) -> int:
    """Collect MOE's official post-secondary institution and course statistics."""
    written = 0
    for metric, dataset_id in INSTITUTION_DATASETS:
        document = _datastore(fetcher, dataset_id)
        written += _save_institution_dataset(db, document, metric, dataset_id)
    for education_level, dataset_id in COURSE_DATASETS:
        document = _datastore(fetcher, dataset_id)
        written += _save_course_dataset(db, document, education_level, dataset_id)
    return written


def _private_fields(description: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    for row in soup(html.unescape(description)).select("tr"):
        cells = [cell.get_text(" ", strip=True) for cell in row.select("th,td")]
        if len(cells) >= 2 and cells[0]:
            fields[cells[0]] = cells[1]
    return fields


def _geo_coordinates(geometry: object) -> tuple[float | None, float | None]:
    """Return GeoJSON coordinates in the database latitude, longitude order."""
    if not isinstance(geometry, dict):
        return None, None
    coordinates = geometry.get("coordinates")
    if not isinstance(coordinates, list) or len(coordinates) < 2:
        return None, None
    try:
        longitude = float(coordinates[0])
        latitude = float(coordinates[1])
    except (TypeError, ValueError):
        return None, None
    return latitude, longitude


def collect_datagov_private_institutions(db: Database, fetcher: Fetcher) -> int:
    """Import SSG's registered private education institution locations."""
    poll_url = (
        "https://api-open.data.gov.sg/v1/public/api/datasets/"
        f"{PRIVATE_INSTITUTIONS_DATASET}/poll-download"
    )
    poll_document = fetcher.get(poll_url, headers=_api_headers())
    try:
        download_url = json.loads(poll_document.body)["data"]["url"]
    except (KeyError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError("data.gov.sg private institution download URL is missing") from exc
    document = fetcher.get(
        download_url,
        record_url=f"https://data.gov.sg/datasets/{PRIVATE_INSTITUTIONS_DATASET}/view",
        headers=_api_headers(),
    )
    try:
        features = json.loads(document.body)["features"]
    except (KeyError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError("private institution dataset is not GeoJSON") from exc

    written = 0
    for feature in features:
        if not isinstance(feature, dict):
            continue
        properties = feature.get("properties")
        geometry = feature.get("geometry")
        if not isinstance(properties, dict):
            continue
        fields = _private_fields(str(properties.get("Description") or ""))
        name = fields.get("NAME_OF_SCHOOL", "").strip()
        if not name:
            continue
        latitude, longitude = _geo_coordinates(geometry)
        address = " ".join(
            value for value in (
                fields.get("HOUSE_NUMBER", "").strip(),
                fields.get("BUILDING_NAME", "").strip(),
                fields.get("STREETNAME", "").strip(),
                fields.get("UNIT_NO", "").strip(),
            ) if value
        )
        institution_id = db.institution(name, "private", "data-gov-sg", PRIVATE_INSTITUTIONS_DATASET)
        profile_source = db.conn.execute(
            """SELECT s.slug
               FROM institution_profiles p
               JOIN raw_documents d ON d.id = p.source_document_id
               JOIN crawl_runs r ON r.id = d.run_id
               JOIN sources s ON s.id = r.source_id
               WHERE p.institution_id = ?""",
            (institution_id,),
        ).fetchone()
        if profile_source and profile_source[0] == "amity-official":
            continue
        existing_profile = db.conn.execute(
            "SELECT extra_json FROM institution_profiles WHERE institution_id = ?",
            (institution_id,),
        ).fetchone()
        preserved_extra: dict[str, object] = {}
        if existing_profile and existing_profile[0]:
            try:
                existing_extra = json.loads(existing_profile[0])
            except (TypeError, json.JSONDecodeError):
                existing_extra = {}
            if isinstance(existing_extra, dict):
                preserved_extra = {
                    key: value for key, value in existing_extra.items()
                    if key.startswith("official")
                }
        extra = {
            **preserved_extra,
            "providerType": "private_education_institution",
            "buildingName": fields.get("BUILDING_NAME", ""),
            "unitNo": fields.get("UNIT_NO", ""),
            "sourceKey": fields.get("INC_CRC", ""),
        }
        db.conn.execute(
            """INSERT INTO institution_profiles
               (institution_id, address, postal_code, website, latitude, longitude,
                extra_json, source_document_id, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, now())
               ON CONFLICT (institution_id) DO UPDATE SET
                 address=EXCLUDED.address, postal_code=EXCLUDED.postal_code,
                 website=EXCLUDED.website, latitude=EXCLUDED.latitude,
                 longitude=EXCLUDED.longitude, extra_json=EXCLUDED.extra_json,
                 source_document_id=EXCLUDED.source_document_id, updated_at=now()""",
            (institution_id, address or None, fields.get("POSTALCODE") or None,
             fields.get("HYPERLINK") or None, latitude, longitude,
             json.dumps(extra, ensure_ascii=False), document.id),
        )
        written += 1
    return written
