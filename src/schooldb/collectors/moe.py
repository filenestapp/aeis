from __future__ import annotations

import json
from datetime import datetime, timezone
from urllib.parse import urlencode

from ..db import Database
from ..http import Fetcher


DATASET_ID = "d_688b934f82c1059ed0a6993d2a829089"
API = "https://data.gov.sg/api/action/datastore_search"


def _level(value: str) -> str:
    value = value.upper()
    if "MIXED LEVEL" in value:
        return "mixed"
    if "PRIMARY" in value:
        return "primary"
    if "SECONDARY" in value:
        return "secondary"
    if "JUNIOR COLLEGE" in value or "CENTRALISED" in value:
        return "jc"
    return "unknown"


def _flag(value: str | None) -> bool | None:
    if value == "Yes":
        return True
    if value == "No":
        return False
    return None


def collect_moe_schools(db: Database, fetcher: Fetcher) -> int:
    url = f"{API}?{urlencode({'resource_id': DATASET_ID, 'limit': 1000})}"
    document = fetcher.get(url)
    payload = json.loads(document.body)
    if not payload.get("success"):
        raise RuntimeError("data.gov.sg returned an unsuccessful response")
    records = payload["result"]["records"]
    now = datetime.now(timezone.utc).isoformat()
    for row in records:
        level = _level(row.get("mainlevel_code", ""))
        institution_id = db.institution(row["school_name"].title(), level, "moe", str(row["_id"]))
        known = {
            "_id", "school_name", "url_address", "address", "postal_code", "telephone_no",
            "email_address", "dgp_code", "zone_code", "type_code", "nature_code", "session_code",
            "mainlevel_code", "sap_ind", "autonomous_ind", "gifted_ind", "ip_ind",
        }
        extra = {key: value for key, value in row.items() if key not in known and value not in (None, "na")}
        db.conn.execute(
            """INSERT INTO institution_profiles
               (institution_id, address, postal_code, planning_area, zone, ownership_type, gender,
                session, website, phone, email, sap, autonomous, gifted, integrated_programme,
                extra_json, source_document_id, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(institution_id) DO UPDATE SET
                 address=excluded.address, postal_code=excluded.postal_code,
                 planning_area=excluded.planning_area, zone=excluded.zone,
                 ownership_type=excluded.ownership_type, gender=excluded.gender,
                 session=excluded.session, website=excluded.website, phone=excluded.phone,
                 email=excluded.email, sap=excluded.sap, autonomous=excluded.autonomous,
                 gifted=excluded.gifted, integrated_programme=excluded.integrated_programme,
                 extra_json=excluded.extra_json, source_document_id=excluded.source_document_id,
                 updated_at=excluded.updated_at""",
            (institution_id, row.get("address", "").strip(), row.get("postal_code"),
             row.get("dgp_code"), row.get("zone_code"), row.get("type_code"),
             row.get("nature_code"), row.get("session_code"), row.get("url_address"),
             row.get("telephone_no"), row.get("email_address"), _flag(row.get("sap_ind")),
             _flag(row.get("autonomous_ind")), _flag(row.get("gifted_ind")),
             _flag(row.get("ip_ind")), json.dumps(extra, ensure_ascii=False), document.id, now),
        )
    return len(records)
