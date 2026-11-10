from __future__ import annotations

import json
import re
from dataclasses import dataclass
from urllib.parse import urlencode

from ..db import Database
from ..http import Fetcher


SOURCE = "onemap"
BASE_URL = "https://www.onemap.gov.sg"
TOKEN_PATH = "/api/auth/post/getToken"
SEARCH_PATH = "/api/common/elastic/search"


@dataclass(frozen=True)
class InstitutionTarget:
    institution_id: int
    name: str
    level: str
    address: str | None
    postal_code: str | None
    extra_json: str


def _valid_coordinate(latitude: object, longitude: object) -> bool:
    try:
        latitude_value = float(latitude)
        longitude_value = float(longitude)
    except (TypeError, ValueError):
        return False
    return 1.1 <= latitude_value <= 1.5 and 103.5 <= longitude_value <= 104.2


def _digits(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def _normalise_text(value: object) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def _search_queries(target: InstitutionTarget) -> list[str]:
    queries: list[str] = []
    postal = _digits(target.postal_code)
    if len(postal) == 6:
        queries.append(postal)
    if target.address:
        queries.append(target.address.strip())
    queries.append(target.name.strip())
    return list(dict.fromkeys(query for query in queries if query))


def _results(body: bytes) -> list[dict[str, object]]:
    try:
        payload = json.loads(body)
    except json.JSONDecodeError as exc:
        raise ValueError("OneMap search response is not JSON") from exc
    values = payload.get("results", []) if isinstance(payload, dict) else []
    return [item for item in values if isinstance(item, dict)] if isinstance(values, list) else []


def _choose_result(target: InstitutionTarget, values: list[dict[str, object]]) -> dict[str, object] | None:
    postal = _digits(target.postal_code)
    target_text = _normalise_text(target.name)
    candidates = [
        item for item in values
        if _valid_coordinate(item.get("LATITUDE"), item.get("LONGITUDE"))
    ]
    if not candidates:
        return None

    def score(item: dict[str, object]) -> tuple[int, int, int]:
        address = _normalise_text(item.get("ADDRESS") or item.get("SEARCHVAL"))
        result_postal = _digits(str(item.get("POSTAL") or ""))
        exact_postal = int(bool(postal and result_postal == postal))
        exact_name = int(bool(target_text and target_text in address))
        address_overlap = len(set(target_text.split()) & set(address.split()))
        return exact_postal, exact_name, address_overlap

    return max(candidates, key=score)


def _target_rows(db: Database) -> list[InstitutionTarget]:
    rows = db.conn.execute(
        """SELECT i.id, i.canonical_name, i.level, p.address, p.postal_code,
                  COALESCE(p.extra_json, '{}'::jsonb)::text
           FROM institutions i
           LEFT JOIN institution_profiles p ON p.institution_id = i.id
           WHERE p.latitude IS NULL OR p.longitude IS NULL
              OR p.latitude NOT BETWEEN 1.1 AND 1.5
              OR p.longitude NOT BETWEEN 103.5 AND 104.2
           ORDER BY (p.institution_id IS NOT NULL) DESC, i.level, i.canonical_name""",
    ).fetchall()
    return [InstitutionTarget(int(row[0]), str(row[1]), str(row[2]), row[3], row[4], str(row[5])) for row in rows]


def _token(fetcher: Fetcher, base_url: str, email: str, password: str) -> str:
    document = fetcher.post_json(
        f"{base_url}{TOKEN_PATH}",
        {"email": email, "password": password},
        record_url=f"{base_url}{TOKEN_PATH}",
    )
    try:
        payload = json.loads(document.body)
        token = payload["access_token"]
    except (KeyError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError("OneMap authentication returned no access token") from exc
    if not isinstance(token, str) or not token.strip():
        raise ValueError("OneMap authentication returned an empty access token")
    return token.strip()


def collect_onemap_coordinates(db: Database, fetcher: Fetcher, limit: int | None = None) -> int:
    """Backfill valid Singapore coordinates for every institution missing them."""
    import os

    email = os.getenv("ONEMAP_EMAIL", "").strip()
    password = os.getenv("ONEMAP_PASSWORD", "")
    if not email or not password:
        raise ValueError("ONEMAP_EMAIL and ONEMAP_PASSWORD are required for coordinate collection")
    base_url = os.getenv("ONEMAP_BASE_URL", BASE_URL).strip().rstrip("/") or BASE_URL
    targets = _target_rows(db)
    if limit is not None:
        targets = targets[:max(0, limit)]
    token = _token(fetcher, base_url, email, password)
    written = 0
    search_cache: dict[str, tuple[int, list[dict[str, object]]]] = {}

    for target in targets:
        selected: dict[str, object] | None = None
        selected_document_id: int | None = None
        selected_query = ""
        for query in _search_queries(target):
            search_url = f"{base_url}{SEARCH_PATH}?{urlencode({'searchVal': query, 'returnGeom': 'Y', 'getAddrDetails': 'Y', 'pageNum': '1'})}"
            cached = search_cache.get(search_url)
            if cached is None:
                document = fetcher.get(
                    search_url,
                    record_url=search_url,
                    headers={"Authorization": token},
                )
                cached = (document.id, _results(document.body))
                search_cache[search_url] = cached
            selected = _choose_result(target, cached[1])
            if selected is not None:
                selected_document_id = cached[0]
                selected_query = query
                break
        if selected is None or selected_document_id is None:
            continue

        latitude = float(selected["LATITUDE"])
        longitude = float(selected["LONGITUDE"])
        address = str(selected.get("ADDRESS") or selected.get("SEARCHVAL") or "").strip() or None
        postal = _digits(str(selected.get("POSTAL") or "")) or None
        try:
            extra = json.loads(target.extra_json) if target.extra_json else {}
        except json.JSONDecodeError:
            extra = {}
        if not isinstance(extra, dict):
            extra = {}
        extra.update({
            "coordinateSource": "OneMap",
            "coordinateQuery": selected_query,
            "coordinateSourceDocumentId": selected_document_id,
        })

        existing = db.conn.execute(
            "SELECT 1 FROM institution_profiles WHERE institution_id = ?",
            (target.institution_id,),
        ).fetchone()
        if existing:
            db.conn.execute(
                """UPDATE institution_profiles
                   SET latitude=?, longitude=?, extra_json=?, updated_at=now()
                   WHERE institution_id=?""",
                (latitude, longitude, json.dumps(extra, ensure_ascii=False), target.institution_id),
            )
        else:
            db.conn.execute(
                """INSERT INTO institution_profiles
                   (institution_id, address, postal_code, latitude, longitude,
                    extra_json, source_document_id, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, now())""",
                (target.institution_id, address, postal, latitude, longitude,
                 json.dumps(extra, ensure_ascii=False), selected_document_id),
            )
        written += 1
    return written
