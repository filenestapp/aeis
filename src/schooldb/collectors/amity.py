from __future__ import annotations

import json
import re
from datetime import date

from ..db import Database
from ..http import Fetcher
from ..parsers import soup


SOURCE = "amity-official"
INSTITUTION_NAME = "AMITY GLOBAL INSTITUTE"
PROFILE_URL = "https://www.amitysingapore.sg/learning-environment/"
PROGRAMMES_URL = "https://www.amitysingapore.sg/programmes/"
WEBSITE_URL = "https://www.amitysingapore.sg/"

# These coordinates were checked against OneMap for the current official
# campus address. They are kept as a fallback when the collector runs without
# a geocoding credential.
CAMPUS_COORDINATES = (1.3018549, 103.8384866)


def _campus_profile(body: bytes) -> tuple[str, str, str]:
    page = soup(body)
    text = " ".join(page.get_text(" ", strip=True).split())
    address_match = re.search(
        r"\b(\d+\s+[A-Za-z][A-Za-z &'/-]*?Road),?\s*(?:Singapore\s*)?S?\(?([0-9]{6})\)?",
        text,
        re.IGNORECASE,
    )
    if address_match is None:
        raise ValueError("Amity official page does not contain a campus address")
    nearest_match = re.search(
        r"\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*\s+MRT)\s+Station,?\s+which is our nearest MRT station",
        text,
    )
    nearest_mrt = f"{' '.join(nearest_match.group(1).split())} Station" if nearest_match else ""
    return address_match.group(1).strip(), address_match.group(2), nearest_mrt


def _programme_links(body: bytes) -> list[dict[str, str]]:
    page = soup(body)
    links: list[dict[str, str]] = []
    seen: set[str] = set()
    for anchor in page.select("a[href]"):
        href = str(anchor.get("href") or "").strip().rstrip("/") + "/"
        title = " ".join(anchor.get_text(" ", strip=True).split())
        if not href.startswith("https://www.amitysingapore.sg/programmes/"):
            continue
        if href == PROGRAMMES_URL or not title or href in seen:
            continue
        seen.add(href)
        links.append({"label": title, "url": href})
    return links


def collect_amity_official(db: Database, fetcher: Fetcher) -> int:
    """Import the current public profile and programme directory for Amity."""
    profile_document = fetcher.get(PROFILE_URL)
    address, postal_code, nearest_mrt = _campus_profile(profile_document.body)
    programme_document = fetcher.get(PROGRAMMES_URL)
    programme_links = _programme_links(programme_document.body)
    if not programme_links:
        raise ValueError("Amity official programme directory returned no programme links")

    institution_id = db.institution(INSTITUTION_NAME, "private", SOURCE)
    current = db.conn.execute(
        "SELECT extra_json FROM institution_profiles WHERE institution_id = ?",
        (institution_id,),
    ).fetchone()
    extra: dict[str, object] = {}
    if current and current[0]:
        try:
            decoded = json.loads(current[0])
            if isinstance(decoded, dict):
                extra.update(decoded)
        except (TypeError, json.JSONDecodeError):
            pass
    extra.update({
        "officialCampusAddress": address,
        "officialCampusPostalCode": postal_code,
        "nearestMrt": nearest_mrt,
        "officialProfileUrl": PROFILE_URL,
        "officialProgrammesUrl": PROGRAMMES_URL,
        "officialProgrammeLinks": programme_links,
    })
    latitude, longitude = CAMPUS_COORDINATES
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
        (institution_id, address, postal_code, WEBSITE_URL, latitude, longitude,
         json.dumps(extra, ensure_ascii=False), profile_document.id),
    )

    data_year = date.today().year
    for link in programme_links:
        db.conn.execute(
            """INSERT INTO school_programmes
               (institution_id, data_year, category, domain, title, source_document_id)
               VALUES (?, ?, 'official', 'Amity programme directory', ?, ?)
               ON CONFLICT (institution_id, data_year, category, title) DO UPDATE SET
                 domain=EXCLUDED.domain, source_document_id=EXCLUDED.source_document_id""",
            (institution_id, data_year, link["label"], programme_document.id),
        )
    return 1 + len(programme_links)
