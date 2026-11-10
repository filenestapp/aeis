from __future__ import annotations

import hashlib
import json
import re
import xml.etree.ElementTree as element_tree
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, urlparse

from ..db import Database
from ..http import Fetcher
from ..parsers import soup


BASE_URL = "https://www.moe.gov.sg"
SITEMAP_URL = f"{BASE_URL}/sitemap.xml"
NEWS_SEARCH_URL = (
    f"{BASE_URL}/search?q=&cid=e4bdd727-f778-4662-a5a8-cd5a737bd031"
    "&filterList=%5B%7B%22type%22%3A%22and%22%2C%22value%22%3A%5B%7B%22type%22%3A%22EqualsTo%22"
    "%2C%22key%22%3A%22contentType%22%2C%22value%22%3A%22News%22%7D%5D%7D%5D"
    "&scope=domain&sortList=%5B%7B%22key%22%3A%22lastUpdatedAt%22%2C%22order%22%3A%22desc%22%7D%5D"
)
ADMISSION_PREFIXES = (
    "/primary/p1-registration",
    "/secondary/dsa",
    "/secondary/s1-posting",
    "/post-secondary/admissions",
    "/preschool/moe-kindergarten/register",
    "/international-students",
    "/returning-singaporeans",
)
AEIS_PREFIXES = (
    "/international-students/aeis",
    "/international-students/s-aeis",
)


def _sitemap(document: bytes) -> list[tuple[str, str | None]]:
    root = element_tree.fromstring(document)
    urls: list[tuple[str, str | None]] = []
    for node in root:
        values = {child.tag.rsplit("}", 1)[-1]: (child.text or "").strip() for child in node}
        if values.get("loc"):
            urls.append((quote(values["loc"], safe="/:%?&=#+,;@-._~"), values.get("lastmod") or None))
    return urls


def _matches_admission(url: str) -> bool:
    path = urlparse(url).path.rstrip("/")
    return any(path == prefix or path.startswith(f"{prefix}/") for prefix in ADMISSION_PREFIXES)


def _matches_aeis(url: str) -> bool:
    path = urlparse(url).path.rstrip("/")
    return any(path == prefix or path.startswith(f"{prefix}/") for prefix in AEIS_PREFIXES)


def _summary(document: bytes) -> tuple[str, str, str | None]:
    page = soup(document)
    title = ""
    for node in (*page.select("main h1"), *page.select("h1"), page.select_one('nav[aria-label="Breadcrumb"] li:last-child'), page.select_one("title")):
        if node:
            candidate = node.get_text(" ", strip=True)
            if candidate:
                title = candidate
                break
    description = page.select_one('meta[name="description"]')
    summary = str(description.get("content", "")).strip() if description else None
    main = page.select_one("main") or page.body
    for node in main.select("script, style, nav, footer, header, noscript"):
        node.decompose()
    body = "\n".join(part.strip() for part in main.get_text("\n").splitlines() if part.strip())
    if not title or not body:
        raise ValueError("MOE page does not contain a title and readable main content")
    return title, body, summary or None


def _current_document(db: Database, url: str, last_modified: str | None) -> bool:
    if last_modified is None:
        return False
    row = db.conn.execute(
        """SELECT sitemap_last_modified = ?::timestamptz
           FROM knowledge_documents WHERE url=?""",
        (last_modified, url),
    ).fetchone()
    return bool(row and row[0])


def _save_document(db: Database, *, url: str, kind: str, last_modified: str | None,
                   document_id: int, body: bytes) -> None:
    title, text, summary = _summary(body)
    db.conn.execute(
        """INSERT INTO knowledge_documents
           (url, kind, title, summary, body_text, sitemap_last_modified, source_document_id, collected_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(url) DO UPDATE SET
             kind=excluded.kind, title=excluded.title, summary=excluded.summary,
             body_text=excluded.body_text, sitemap_last_modified=excluded.sitemap_last_modified,
             source_document_id=excluded.source_document_id, collected_at=excluded.collected_at""",
        (url, kind, title, summary, text, last_modified, document_id, datetime.now(timezone.utc).isoformat()),
    )


def _decode(value: str) -> str | None:
    if value == "null":
        return None
    return json.loads(value.replace('\\"', '"'))


EVENT_PATTERN = re.compile(
    r'event_title\\":\\"(?P<title>.*?)\\",\s*\\"background_color.*?'
    r'\\"event_description\\":(?P<description>null|\\".*?\\"),\s*'
    r'\\"publish_date\\":(?P<published>null|\\".*?\\"),\s*'
    r'\\"event_start\\":\\"(?P<start>.*?)\\",\s*'
    r'\\"event_end\\":(?P<end>null|\\".*?\\"),\s*'
    r'\\"event_link\\":(?P<link>null|\\".*?\\"),\s*'
    r'.*?\\"tags\\":(?P<tags>\[.*?\]),\s*\\"content_type\\":\\"Events\\"',
    re.DOTALL,
)


def _calendar_events(document: bytes) -> list[dict[str, object]]:
    scripts = "\n".join(node.string or "" for node in soup(document).select("script"))
    items: list[dict[str, object]] = []
    for match in EVENT_PATTERN.finditer(scripts):
        values = match.groupdict()
        title = _decode(f'\\"{values["title"]}\\"') or ""
        start = _decode(f'\\"{values["start"]}\\"')
        if not title or not start:
            continue
        tail = scripts[match.start():match.start() + 4000]
        category = re.search(r'Calendar_Category_id.*?\\"name\\":\\"(.*?)\\"', tail)
        levels = re.findall(r'Event_Group_id.*?\\"title\\":\\"(.*?)\\"', tail)
        items.append({
            "title": title,
            "description": _decode(values["description"]),
            "start": start,
            "end": _decode(values["end"]),
            "link": _decode(values["link"]),
            "category": _decode(f'\\"{category.group(1)}\\"') if category else None,
            "tags": json.loads(values["tags"].replace('\\"', '"')),
            "levels": [_decode(f'\\"{level}\\"') for level in levels],
        })
    return items


def _save_calendar_events(db: Database, document_id: int, body: bytes) -> int:
    count = 0
    for event in _calendar_events(body):
        event_key = hashlib.sha256(json.dumps(
            [event["title"], event["start"], event["end"], event["category"]], sort_keys=True
        ).encode()).hexdigest()
        link = event["link"]
        if isinstance(link, str) and link.startswith("/"):
            link = f"{BASE_URL}{link}"
        db.conn.execute(
            """INSERT INTO academic_calendar_events
               (event_key, title, description, event_start, event_end, category, tags, education_levels, event_url, source_document_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(event_key) DO UPDATE SET
                 title=excluded.title, description=excluded.description, event_start=excluded.event_start,
                 event_end=excluded.event_end, category=excluded.category, tags=excluded.tags,
                 education_levels=excluded.education_levels, event_url=excluded.event_url,
                 source_document_id=excluded.source_document_id, collected_at=now()""",
            (event_key, event["title"], event["description"], event["start"], event["end"], event["category"],
             event["tags"], [level for level in event["levels"] if level], link, document_id),
        )
        count += 1
    return count


def repair_moe_knowledge(db: Database, fetcher: Fetcher) -> int:
    """Restore parsed knowledge text from already retained raw MOE documents."""
    rows = db.conn.execute(
        """SELECT k.id, r.storage_path FROM knowledge_documents k
           JOIN raw_documents r ON r.id=k.source_document_id
           WHERE k.title='' OR k.body_text=''"""
    ).fetchall()
    for document_id, storage_path in rows:
        title, body, summary = _summary(Path(storage_path).read_bytes())
        db.conn.execute(
            "UPDATE knowledge_documents SET title=?, body_text=?, summary=?, collected_at=? WHERE id=?",
            (title, body, summary, datetime.now(timezone.utc).isoformat(), document_id),
        )
    db.conn.commit()
    return len(rows)


def collect_moe_knowledge(db: Database, fetcher: Fetcher) -> int:
    sitemap = fetcher.get(SITEMAP_URL)
    urls = [(url, modified) for url, modified in _sitemap(sitemap.body) if _matches_admission(url)]
    count = 0
    for url, modified in urls:
        if _current_document(db, url, modified):
            continue
        page = fetcher.get(url)
        _save_document(db, url=url, kind="admission", last_modified=modified, document_id=page.id, body=page.body)
        db.conn.commit()
        count += 1

    calendar = fetcher.get(f"{BASE_URL}/calendar")
    _save_document(db, url=f"{BASE_URL}/calendar", kind="calendar", last_modified=None, document_id=calendar.id, body=calendar.body)
    count += _save_calendar_events(db, calendar.id, calendar.body)
    db.conn.commit()
    return count


def collect_moe_news(db: Database, fetcher: Fetcher) -> int:
    # Preserve the public SearchSG query that defines the official News scope;
    # use the MOE sitemap for complete, stable, canonical article URLs.
    fetcher.get(NEWS_SEARCH_URL)
    sitemap = fetcher.get(SITEMAP_URL)
    urls = [(url, modified) for url, modified in _sitemap(sitemap.body) if urlparse(url).path.startswith("/news/")]
    count = 0
    for url, modified in urls:
        if _current_document(db, url, modified):
            continue
        page = fetcher.get(url)
        _save_document(db, url=url, kind="news", last_modified=modified, document_id=page.id, body=page.body)
        db.conn.commit()
        count += 1
    return count


def collect_moe_aeis(db: Database, fetcher: Fetcher) -> int:
    """Collect and tag every official AEIS and S-AEIS knowledge page."""
    sitemap = fetcher.get(SITEMAP_URL)
    urls = [(url, modified) for url, modified in _sitemap(sitemap.body) if _matches_aeis(url)]
    count = 0
    for url, modified in urls:
        if _current_document(db, url, modified):
            continue
        page = fetcher.get(url)
        _save_document(db, url=url, kind="admission", last_modified=modified, document_id=page.id, body=page.body)
        db.conn.commit()
        count += 1
    for url, _ in urls:
        row = db.conn.execute("SELECT id FROM knowledge_documents WHERE url=?", (url,)).fetchone()
        if row is None:
            continue
        db.conn.execute(
            "INSERT INTO knowledge_document_topics(document_id, topic) VALUES (?, 'aeis') ON CONFLICT DO NOTHING",
            (row[0],),
        )
        if urlparse(url).path.startswith("/international-students/s-aeis"):
            db.conn.execute(
                "INSERT INTO knowledge_document_topics(document_id, topic) VALUES (?, 's-aeis') ON CONFLICT DO NOTHING",
                (row[0],),
            )
    db.conn.commit()
    return count
