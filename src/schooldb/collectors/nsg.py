from __future__ import annotations

import re
import subprocess
import unicodedata
from urllib.error import HTTPError
from collections import defaultdict
from html import unescape
from pathlib import Path

from ..db import Database
from ..http import Fetcher
from ..parsers import soup


BASE_URL = "https://nsg.moe.edu.sg"
SEED_URL = f"{BASE_URL}/results/getsport/sssc/VOLLEYBALL"
LIST_URL = f"{BASE_URL}/results/GetResultList"
DIALOG_URL = f"{BASE_URL}/results/GetResultDialog"
BROWSER_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
)


def _phrase(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", value).strip()


def _token(document: bytes) -> str:
    node = soup(document).select_one('input[name="__RequestVerificationToken"]')
    if node is None or not node.get("value"):
        raise ValueError("NSG page does not include a request verification token")
    return str(node["value"])


def _events(document: bytes):
    for node in soup(document).select(".tab-result[data-post-id]"):
        title = node.select_one(".list-headertitle")
        date = node.select_one(".list-dates")
        if title is None:
            continue
        yield {
            "post_id": int(node["data-post-id"]),
            "council": str(node.get("data-post-council", "")),
            "title": title.get_text(" ", strip=True),
            "date": date.get_text(" ", strip=True) if date else "",
            "has_next": str(node.get("data-post-nextrow", "0")) == "1",
        }


def _year(title: str) -> int | None:
    match = re.search(r"\b(20\d{2})\b", title)
    return int(match.group(1)) if match else None


def _sport(title: str) -> str | None:
    sports = (
        "badminton", "basketball", "bowling", "canoeing", "cricket", "cross country", "fencing",
        "floorball", "football", "golf", "gymnastics", "hockey", "judo", "netball", "rope skipping",
        "rugby", "sailing", "sepaktakraw", "shooting", "softball", "squash", "swimming", "table tennis",
        "taekwondo", "tennis", "track", "volleyball", "water polo", "wushu",
    )
    lowered = title.lower()
    return next((sport.title() for sport in sports if sport in lowered), None)


def _attachments(document: bytes):
    page = soup(document)
    for link in page.select(".result-container a[href]"):
        url = str(link["href"])
        if url.startswith("http"):
            yield link.get_text(" ", strip=True), url


def _candidates(db: Database) -> list[tuple[str, int]]:
    # NSG PDFs are official event material, so resolve only against the official
    # canonical name. Third-party aliases may be abbreviated and can otherwise
    # incorrectly join different schools with similar names.
    rows = db.conn.execute("SELECT canonical_name AS name, id AS institution_id FROM institutions").fetchall()
    names: dict[str, set[int]] = defaultdict(set)
    for name, institution_id in rows:
        phrase = _phrase(str(name))
        if len(phrase.split()) >= 2:
            names[phrase].add(int(institution_id))
    return sorted(
        ((phrase, next(iter(ids))) for phrase, ids in names.items() if len(ids) == 1),
        key=lambda item: len(item[0]), reverse=True,
    )


def _mentioned_institutions(pdf: bytes, candidates: list[tuple[str, int]]) -> set[int]:
    result = subprocess.run(
        ["pdftotext", "-layout", "-", "-"], input=pdf, capture_output=True, check=False,
    )
    if result.returncode:
        return set()
    text = f" {_phrase(result.stdout.decode(errors='ignore'))} "
    return {institution_id for phrase, institution_id in candidates if f" {phrase} " in text}


def reconcile_nsg_mentions(db: Database) -> int:
    """Rebuild school-to-event links from cached official PDF attachments."""
    candidates = _candidates(db)
    rows = db.conn.execute(
        """SELECT a.id, a.event_id, d.storage_path
           FROM nsg_attachments a
           JOIN raw_documents d ON d.id = a.document_id
           WHERE a.document_id IS NOT NULL"""
    ).fetchall()
    db.conn.execute("DELETE FROM nsg_school_mentions")
    count = 0
    for attachment_id, event_id, storage_path in rows:
        try:
            pdf = Path(str(storage_path)).read_bytes()
        except OSError:
            continue
        for institution_id in _mentioned_institutions(pdf, candidates):
            db.conn.execute(
                """INSERT INTO nsg_school_mentions(institution_id, event_id, attachment_id)
                   VALUES (?, ?, ?) ON CONFLICT DO NOTHING""",
                (institution_id, event_id, attachment_id),
            )
            count += 1
    db.conn.commit()
    return count


def collect_nsg_reconcile(db: Database, _: Fetcher) -> int:
    return reconcile_nsg_mentions(db)


def _event_id(db: Database, event: dict[str, object], document_id: int) -> int:
    row = db.conn.execute(
        """INSERT INTO nsg_events
           (post_id, council, title, sport, event_date, event_year, listing_document_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(post_id) DO UPDATE SET
             council=excluded.council, title=excluded.title, sport=excluded.sport,
             event_date=excluded.event_date, event_year=excluded.event_year,
             listing_document_id=excluded.listing_document_id
           RETURNING id""",
        (event["post_id"], event["council"], event["title"], _sport(str(event["title"])),
         event["date"], _year(str(event["title"])), document_id),
    ).fetchone()
    return int(row[0])


def collect_nsg_results(db: Database, fetcher: Fetcher) -> int:
    fetcher.user_agent = BROWSER_USER_AGENT
    fetcher.delay = max(fetcher.delay, 1.0)
    seed = fetcher.get(SEED_URL)
    token = _token(seed.body)
    candidates = _candidates(db)
    count = 0
    page_number = 1
    last_year = ""
    seen: set[int] = set()

    while True:
        payload = {
            "relevancelist": ["GATEWAY_POST_RELEVANCE_PRI", "GATEWAY_POST_RELEVANCE_SJC"],
            "sport": "",
            "pageNum": str(page_number),
            "lastyr": last_year,
        }
        listing = fetcher.post_json(
            LIST_URL, payload, {"__RequestVerificationToken": token},
            f"{LIST_URL}?page={page_number}&lastyr={last_year}",
        )
        events = list(_events(listing.body))
        if not events:
            break
        for event in events:
            post_id = int(event["post_id"])
            if post_id in seen:
                continue
            seen.add(post_id)
            event_id = _event_id(db, event, listing.id)
            detail_ready = db.conn.execute(
                "SELECT detail_document_id IS NOT NULL FROM nsg_events WHERE id=?", (event_id,)
            ).fetchone()[0]
            if detail_ready:
                continue
            detail = fetcher.post_json(
                DIALOG_URL, {"id": post_id}, {"__RequestVerificationToken": token},
                f"{DIALOG_URL}?id={post_id}",
            )
            db.conn.execute("UPDATE nsg_events SET detail_document_id=? WHERE id=?", (detail.id, event_id))
            for filename, url in _attachments(detail.body):
                attachment = db.conn.execute(
                    """INSERT INTO nsg_attachments(event_id, filename, url)
                       VALUES (?, ?, ?) ON CONFLICT(event_id, url) DO UPDATE SET filename=excluded.filename
                       RETURNING id, document_id""",
                    (event_id, unescape(filename), url),
                ).fetchone()
                attachment_id, document_id = int(attachment[0]), attachment[1]
                if not url.lower().split("?", 1)[0].endswith(".pdf"):
                    continue
                if document_id is None:
                    status = db.conn.execute(
                        "SELECT fetch_status FROM nsg_attachments WHERE id=?", (attachment_id,)
                    ).fetchone()[0]
                    if status == "missing":
                        continue
                    try:
                        pdf = fetcher.get(url)
                    except HTTPError as exc:
                        if exc.code != 404:
                            raise
                        db.conn.execute(
                            "UPDATE nsg_attachments SET fetch_status='missing', fetch_error=? WHERE id=?",
                            (f"HTTP {exc.code}", attachment_id),
                        )
                        print(f"nsg-results: attachment unavailable (404): {url}", flush=True)
                        continue
                    db.conn.execute("UPDATE nsg_attachments SET document_id=? WHERE id=?", (pdf.id, attachment_id))
                    db.conn.execute("UPDATE nsg_attachments SET fetch_status='complete', fetch_error=NULL WHERE id=?", (attachment_id,))
                    for institution_id in _mentioned_institutions(pdf.body, candidates):
                        db.conn.execute(
                            """INSERT INTO nsg_school_mentions(institution_id, event_id, attachment_id)
                               VALUES (?, ?, ?) ON CONFLICT DO NOTHING""",
                            (institution_id, event_id, attachment_id),
                        )
                count += 1
        years = re.findall(r'data-year="(20\d{2})"', listing.body.decode(errors="ignore"))
        if years:
            last_year = years[-1]
        db.conn.commit()
        print(f"nsg-results: processed page {page_number}, events {len(seen)}", flush=True)
        if not events[-1]["has_next"]:
            break
        page_number += 1
    return count
