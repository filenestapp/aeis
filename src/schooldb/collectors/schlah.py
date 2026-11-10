from __future__ import annotations

import re

from ..db import Database
from ..http import Fetcher
from ..parsers import next_data, soup


CATEGORIES = {
    "sports-and-games-competition": "Sports & Games Competition",
    "youth-festival-arts-presentation": "Youth Festival Arts Presentation",
    "uniformed-groups-unit-recognition": "Uniformed Groups Unit Recognition",
}


def collect_schlah_cca(db: Database, fetcher: Fetcher) -> int:
    written = 0
    for level in ("primary", "secondary"):
        for slug, category in CATEGORIES.items():
            url = f"https://schlah.com/{level}-schools/rankings/{slug}"
            document = fetcher.get(url)
            page = soup(document.body)
            payload = next_data(page)
            title = page.title.get_text(" ", strip=True) if page.title else ""
            years = [int(value) for value in re.findall(r"20\d{2}", title)]
            ranking_year = years[-1] if years else 0
            for item in payload["sortedSchools"]:
                school = item["schoolInfo"]
                institution_id = db.institution(
                    school["schoolName"], level, "schlah", school.get("schoolSlug"), school.get("schoolCode")
                )
                outcomes = item.get("outcomes", [])
                db.conn.execute(
                    """INSERT OR REPLACE INTO cca_rankings
                       (institution_id, ranking_year, level, category, rank, methodology_note, source_document_id)
                       VALUES (?, ?, ?, ?, ?, ?, ?)""",
                    (institution_id, ranking_year, level, category, item["rank"],
                     "SchLah aggregate ranking over the outcomes embedded in this page", document.id),
                )
                written += 1
                for outcome in outcomes:
                    db.conn.execute(
                        """INSERT OR IGNORE INTO cca_outcomes
                           (institution_id, year, category, activity, award, gender, region, division,
                            source_document_id)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (institution_id, outcome["outcomeYear"], outcome["outcomeCategory"],
                         outcome["outcomeName"], outcome.get("outcomeAward") or "",
                         outcome.get("outcomeGender") or "", outcome.get("outcomeRegion") or "",
                         outcome.get("outcomeDivision") or "", document.id),
                    )
                    written += 1
    return written
