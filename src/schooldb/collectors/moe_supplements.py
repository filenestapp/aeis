from __future__ import annotations

import json
from urllib.parse import urlencode

from ..db import Database
from ..http import Fetcher


API = "https://data.gov.sg/api/action/datastore_search"
DATA_YEAR = 2026
DATASETS = {
    "subjects": "d_f1d144e423570c9d84dbc5102c2e664d",
    "ccas": "d_9aba12b5527843afb0b2e8e4ed6ac6bd",
    "programmes": "d_b0697d22a7837a4eddf72efb66a36fc2",
    "distinctive": "d_db1faeea02c646fa3abccfa5aba99214",
}


def _level(name: str, section: str = "") -> str | None:
    value = f"{name} {section}".upper()
    if "PRIMARY" in value:
        return "primary"
    if "SECONDARY" in value:
        return "secondary"
    if "JUNIOR COLLEGE" in value or "PRE-UNIVERSITY" in value or "CENTRALISED" in value:
        return "jc"
    return None


def _records(fetcher: Fetcher, dataset_id: str):
    url = f"{API}?{urlencode({'resource_id': dataset_id, 'limit': 20000})}"
    document = fetcher.get(url)
    payload = json.loads(document.body)
    if not payload.get("success"):
        raise RuntimeError(f"data.gov.sg returned an unsuccessful response for {dataset_id}")
    result = payload["result"]
    records = result["records"]
    if len(records) != result["total"]:
        raise RuntimeError(f"data.gov.sg returned {len(records)} of {result['total']} rows for {dataset_id}")
    return document, records


def collect_moe_supplements(db: Database, fetcher: Fetcher) -> int:
    # Public access permits four datastore calls per ten seconds.
    fetcher.delay = max(fetcher.delay, 3.0)
    count = 0

    document, records = _records(fetcher, DATASETS["subjects"])
    for row in records:
        name = row["School_Name"].strip()
        subject = (row.get("Subject_Desc") or "").strip()
        if not subject:
            continue
        institution_id = db.official_institution(name, _level(name))
        db.conn.execute(
            """INSERT INTO school_subjects(institution_id, data_year, subject, source_document_id)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(institution_id, data_year, subject) DO UPDATE SET
                 source_document_id=excluded.source_document_id""",
            (institution_id, DATA_YEAR, subject, document.id),
        )
        count += 1

    document, records = _records(fetcher, DATASETS["ccas"])
    for row in records:
        name = row["School_name"].strip()
        section = (row.get("school_section") or "").strip()
        institution_id = db.official_institution(name, _level(name, section))
        grouping, generic = _cca_grouping_and_name(row)
        db.conn.execute(
            """INSERT INTO school_current_ccas
               (institution_id, data_year, school_section, grouping, generic_name,
                customized_name, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(institution_id, data_year, school_section, grouping, generic_name,
                           customized_name) DO UPDATE SET
                 source_document_id=excluded.source_document_id""",
            (institution_id, DATA_YEAR, section, grouping, generic,
             (row.get("cca_customized_name") or "").strip(), document.id),
        )
        count += 1

    document, records = _records(fetcher, DATASETS["programmes"])
    for row in records:
        name = row["school_name"].strip()
        institution_id = db.official_institution(name, _level(name))
        db.conn.execute(
            """INSERT INTO school_programmes
               (institution_id, data_year, category, domain, title, source_document_id)
               VALUES (?, ?, 'moe', '', ?, ?)
               ON CONFLICT(institution_id, data_year, category, title) DO UPDATE SET
                 domain=excluded.domain, source_document_id=excluded.source_document_id""",
            (institution_id, DATA_YEAR, row["moe_programme_desc"].strip(), document.id),
        )
        count += 1

    document, records = _records(fetcher, DATASETS["distinctive"])
    for row in records:
        name = row["school_name"].strip()
        institution_id = db.official_institution(name, _level(name))
        for category, domain_key, title_key in (
            ("alp", "alp_domain", "alp_title"),
            ("llp", "llp_domain1", "llp_title"),
        ):
            title = (row.get(title_key) or "").strip()
            if not title:
                continue
            db.conn.execute(
                """INSERT INTO school_programmes
                   (institution_id, data_year, category, domain, title, source_document_id)
                   VALUES (?, ?, ?, ?, ?, ?)
                   ON CONFLICT(institution_id, data_year, category, title) DO UPDATE SET
                     domain=excluded.domain, source_document_id=excluded.source_document_id""",
                (institution_id, DATA_YEAR, category, (row.get(domain_key) or "").strip(),
                 title, document.id),
            )
            count += 1
    return count


CCA_GROUPINGS = {
    "PHYSICAL SPORTS", "UNIFORMED GROUPS", "VISUAL AND PERFORMING ARTS",
    "CLUBS AND SOCIETIES", "OTHERS",
}


def _cca_grouping_and_name(row: dict[str, str]) -> tuple[str, str]:
    """Return (grouping, generic name) for a CCA dataset row.

    The data.gov.sg CCA dataset publishes the grouping (e.g. PHYSICAL SPORTS)
    under ``cca_generic_name`` and the CCA (e.g. BADMINTON) under
    ``cca_grouping_desc``. Detect that by the known grouping names so the
    columns stay right if MOE ever fixes the dataset.
    """
    grouping = (row.get("cca_grouping_desc") or "").strip()
    generic = (row.get("cca_generic_name") or "").strip()
    if generic.upper() in CCA_GROUPINGS and grouping.upper() not in CCA_GROUPINGS:
        return generic, grouping
    return grouping, generic
