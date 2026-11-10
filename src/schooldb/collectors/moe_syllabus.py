from __future__ import annotations

import hashlib
import json
import re
import subprocess
import unicodedata
from datetime import datetime, timezone
from html import unescape
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit, urlunsplit

from ..db import Database
from ..http import Fetcher
from ..parsers import soup


BASE_URL = "https://www.moe.gov.sg"
LANDING_PAGE_URL = f"{BASE_URL}/primary/curriculum/syllabus"
_RSC_PUSH_PATTERN = re.compile(r'self\.__next_f\.push\(\[1,"(.*)"\]\)\s*$', re.DOTALL)
_YEAR_PATTERN = re.compile(r"\b(20\d{2})\b")
_PDF_PATTERN = re.compile(r"\.pdf(?:$|[?#])", re.IGNORECASE)
_MAX_CHUNK_CHARACTERS = 6000
_GRADE_RANGE_PATTERN = re.compile(
    r"\b(?:primary|p|darjah)\s*([1-6])\s*(?:-|–|—|to|and)\s*(?:(?:primary|p|darjah)\s*)?([1-6])\b",
    re.IGNORECASE,
)
_GRADE_PATTERN = re.compile(r"\b(?:primary|p|darjah)\s*([1-6])\b", re.IGNORECASE)
_GRADE_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}
_GRADE_WORD_RANGE_PATTERN = re.compile(
    r"\bprimary\s+(one|two|three|four|five|six)\s*(?:-|–|—|to|and)\s*"
    r"(?:primary\s+)?(one|two|three|four|five|six)\b",
    re.IGNORECASE,
)
_GRADE_WORD_PATTERN = re.compile(
    r"\bprimary\s+(one|two|three|four|five|six)\b", re.IGNORECASE
)


def _rsc_markup(document: bytes) -> str:
    """Decode Next.js RSC script payloads that contain the accordion HTML."""
    page = soup(document)
    decoded: list[str] = []
    for node in page.select("script"):
        raw = node.string or ""
        match = _RSC_PUSH_PATTERN.search(raw)
        if not match:
            continue
        try:
            decoded.append(json.loads(f'"{match.group(1)}"'))
        except json.JSONDecodeError:
            # A future RSC format should not hide links that are still present as
            # escaped markup.  The conservative replacements below are scoped to
            # HTML delimiters and quotes only.
            decoded.append(
                raw.replace(r"\u003c", "<")
                .replace(r"\u003e", ">")
                .replace(r"\u0026", "&")
                .replace(r'\"', '"')
            )
    # Accordion content is itself a JSON string inside the RSC payload, so its
    # HTML attributes can still carry one layer of escaped quotes/newlines.
    return "\n".join(decoded).replace(r'\"', '"').replace(r"\n", "\n")


def _canonical_url(value: str, base_url: str = BASE_URL) -> str:
    parsed = urlsplit(urljoin(base_url, value.strip().strip('\\"')))
    path = quote(parsed.path, safe="/%:@!$&'()*+,;=-._~")
    query = quote(parsed.query, safe="=&%:@!$'()*+,;/?-._~")
    return urlunsplit((parsed.scheme, parsed.netloc, path, query, ""))


def _clean_text(value: str) -> str:
    value = unescape(value)
    value = "".join(character for character in value if unicodedata.category(character) != "Cf")
    return value.strip()


def _subject(title: str) -> str:
    value = title.lower()
    for pattern, subject in (
        ("english language", "english"),
        ("mathematics", "mathematics"),
        ("science", "science"),
        ("chinese", "chinese"),
        ("malay", "malay"),
        ("tamil", "tamil"),
        ("physical education", "physical_education"),
        ("social studies", "social_studies"),
        ("character and citizenship education", "character_and_citizenship_education"),
        ("music", "music"),
        ("art", "art"),
    ):
        if pattern in value:
            return subject
    return "other"


def _syllabus_links(document: bytes) -> list[dict[str, object]]:
    """Extract and de-duplicate every PDF currently listed on the MOE page."""
    markup = _rsc_markup(document)
    links: dict[str, dict[str, object]] = {}
    for anchor in soup(markup).select("a[href]"):
        raw_url = str(anchor.get("href", "")).strip().strip('\\"')
        if not _PDF_PATTERN.search(raw_url):
            continue
        url = _canonical_url(raw_url)
        title = _clean_text(anchor.get_text(" ", strip=True))
        if not title:
            title = Path(urlsplit(url).path).stem.replace("_", " ")
        year_match = _YEAR_PATTERN.search(title)
        item = {
            "url": url,
            "title": title,
            "subject": _subject(title),
            "version_year": int(year_match.group(1)) if year_match else None,
        }
        links.setdefault(url, item)
    return list(links.values())


def _pdf_text(path: str) -> tuple[str, int]:
    """Extract text while retaining page boundaries for retrieval citations."""
    try:
        info = subprocess.run(
            ["pdfinfo", path], check=True, capture_output=True, text=True, timeout=60
        ).stdout
        pages_match = re.search(r"^Pages:\s*(\d+)", info, re.MULTILINE)
        page_count = int(pages_match.group(1)) if pages_match else 0
        extraction = subprocess.run(
            ["pdftotext", "-layout", "-enc", "UTF-8", path, "-"],
            check=True,
            capture_output=True,
            text=True,
            timeout=180,
        ).stdout
    except (FileNotFoundError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(f"could not extract PDF text from {path}: {exc}") from exc
    return extraction, max(page_count, extraction.count("\f") + (1 if extraction else 0))


def _page_chunks(text: str) -> list[dict[str, object]]:
    pages: list[tuple[int, str]] = []
    for page_number, raw_page in enumerate(text.split("\f"), start=1):
        lines = [line.rstrip() for line in raw_page.splitlines()]
        while lines and not lines[0].strip():
            lines.pop(0)
        while lines and not lines[-1].strip():
            lines.pop()
        content = "\n".join(lines).strip()
        if content:
            pages.append((page_number, content))

    chunks: list[dict[str, object]] = []
    current_pages: list[tuple[int, str]] = []
    current_length = 0
    for page_number, content in pages:
        if current_pages and current_length + len(content) > _MAX_CHUNK_CHARACTERS:
            chunks.append(_make_chunk(current_pages, len(chunks)))
            current_pages = []
            current_length = 0
        current_pages.append((page_number, content))
        current_length += len(content)
    if current_pages:
        chunks.append(_make_chunk(current_pages, len(chunks)))
    return chunks


def _make_chunk(pages: list[tuple[int, str]], index: int) -> dict[str, object]:
    content = "\n\n".join(value for _, value in pages).strip()
    first_line = next((line.strip() for line in content.splitlines() if line.strip()), "")
    return {
        "chunk_index": index,
        "heading": first_line[:240],
        "page_start": pages[0][0],
        "page_end": pages[-1][0],
        "content_text": content,
        "token_count": len(re.findall(r"\S+", content)),
    }


def _grade_coverage(title: str, subject: str, body_text: str) -> list[dict[str, object]]:
    """Infer current primary-grade coverage from explicit syllabus wording."""
    title_value = title.lower()
    content_value = body_text.lower()
    if "foundation" in title_value:
        return [
            {"grade": grade, "programme": "foundation", "method": "explicit_title", "confidence": 1.0,
             "rationale": "The syllabus title explicitly identifies the Foundation primary programme."}
            for grade in (5, 6)
        ]
    if "one to three" in title_value or "1 to 3" in title_value:
        programme = "higher" if "higher" in title_value else "standard"
        return [
            {"grade": grade, "programme": programme, "method": "explicit_title", "confidence": 1.0,
             "rationale": "The syllabus title explicitly limits coverage to Primary 1 to Primary 3."}
            for grade in (1, 2, 3)
        ]
    if subject == "science" and "primary three to six" in content_value:
        return [
            {"grade": grade, "programme": "standard", "method": "explicit_content", "confidence": 1.0,
             "rationale": "The syllabus text explicitly states Primary Three to Six."}
            for grade in (3, 4, 5, 6)
        ]
    if subject == "mathematics" and "p1-4 syllabus is common" in content_value:
        rows = [
            {"grade": grade, "programme": "common", "method": "explicit_content", "confidence": 1.0,
             "rationale": "The syllabus states that Primary 1 to Primary 4 is common to all students."}
            for grade in (1, 2, 3, 4)
        ]
        for grade in (5, 6):
            for programme in ("standard", "foundation"):
                rows.append({
                    "grade": grade,
                    "programme": programme,
                    "method": "explicit_content",
                    "confidence": 1.0,
                    "rationale": "The syllabus explicitly separates Standard and Foundation Mathematics at Primary 5 and 6.",
                })
        return rows
    return [
        {"grade": grade, "programme": "standard", "method": "curriculum_rule", "confidence": 0.95,
         "rationale": "The current primary syllabus covers the full Primary 1 to Primary 6 programme."}
        for grade in range(1, 7)
    ]


def _chunk_grade_coverage(content: str, document_grades: set[int]) -> list[dict[str, object]]:
    """Map a retrieval chunk to explicit grade mentions or its document scope."""
    grades: set[int] = set()
    for match in _GRADE_RANGE_PATTERN.finditer(content):
        start, end = int(match.group(1)), int(match.group(2))
        grades.update(range(min(start, end), max(start, end) + 1))
    for match in _GRADE_WORD_RANGE_PATTERN.finditer(content):
        start, end = _GRADE_WORDS[match.group(1).lower()], _GRADE_WORDS[match.group(2).lower()]
        grades.update(range(min(start, end), max(start, end) + 1))
    grades.update(int(match.group(1)) for match in _GRADE_PATTERN.finditer(content))
    grades.update(_GRADE_WORDS[match.group(1).lower()] for match in _GRADE_WORD_PATTERN.finditer(content))
    grades.intersection_update(document_grades)
    if grades:
        return [
            {
                "grade": grade,
                "method": "explicit_content",
                "confidence": 0.95,
                "rationale": "The chunk explicitly names this primary grade or an inclusive grade range.",
            }
            for grade in sorted(grades)
        ]
    return [
        {
            "grade": grade,
            "method": "document_scope",
            "confidence": 0.6,
            "rationale": "The chunk is general curriculum guidance within a syllabus that covers this grade.",
        }
        for grade in sorted(document_grades)
    ]


def analyse_moe_primary_syllabus(db: Database, fetcher: Fetcher | None = None) -> int:
    """Mark current syllabus versions and materialise subject-grade coverage."""
    del fetcher
    db.conn.execute("UPDATE syllabus_documents SET is_current = false")
    db.conn.execute(
        """UPDATE syllabus_documents d SET is_current = true
           FROM (
             SELECT subject, max(version_year) AS version_year
             FROM syllabus_documents
             WHERE version_year IS NOT NULL
             GROUP BY subject
           ) latest
           WHERE d.subject = latest.subject AND d.version_year = latest.version_year"""
    )
    db.conn.execute("DELETE FROM syllabus_document_grades")
    db.conn.execute("DELETE FROM syllabus_chunk_grades")
    rows = db.conn.execute(
        """SELECT id::text, title, subject, body_text
           FROM syllabus_documents WHERE is_current
           ORDER BY subject, title"""
    ).fetchall()
    written = 0
    for document_id, title, subject, body_text in rows:
        document_coverage = _grade_coverage(str(title), str(subject), str(body_text))
        for coverage in document_coverage:
            db.conn.execute(
                """INSERT INTO syllabus_document_grades
                   (syllabus_document_id, grade, programme, evidence_method, confidence, rationale, analysed_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(syllabus_document_id, grade, programme) DO UPDATE SET
                     evidence_method=excluded.evidence_method, confidence=excluded.confidence,
                     rationale=excluded.rationale, analysed_at=excluded.analysed_at""",
                (
                    document_id,
                    coverage["grade"],
                    coverage["programme"],
                    coverage["method"],
                    coverage["confidence"],
                    coverage["rationale"],
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            written += 1
        document_grades = {int(coverage["grade"]) for coverage in document_coverage}
        chunks = db.conn.execute(
            """SELECT id::text, content_text FROM syllabus_chunks
               WHERE syllabus_document_id = ? ORDER BY chunk_index""",
            (document_id,),
        ).fetchall()
        for chunk_id, content_text in chunks:
            for coverage in _chunk_grade_coverage(str(content_text), document_grades):
                db.conn.execute(
                    """INSERT INTO syllabus_chunk_grades
                       (syllabus_chunk_id, grade, evidence_method, confidence, rationale, analysed_at)
                       VALUES (?, ?, ?, ?, ?, ?)
                       ON CONFLICT(syllabus_chunk_id, grade) DO UPDATE SET
                         evidence_method=excluded.evidence_method, confidence=excluded.confidence,
                         rationale=excluded.rationale, analysed_at=excluded.analysed_at""",
                    (
                        chunk_id,
                        coverage["grade"],
                        coverage["method"],
                        coverage["confidence"],
                        coverage["rationale"],
                        datetime.now(timezone.utc).isoformat(),
                    ),
                )
                written += 1
    db.conn.commit()
    return written


def _upsert_document(db: Database, item: dict[str, object], document_id: int, storage_path: str) -> int:
    raw_text, page_count = _pdf_text(storage_path)
    body_text = raw_text.strip()
    chunks = _page_chunks(raw_text)
    metadata = {
        "landingPage": LANDING_PAGE_URL,
        "sourceSha256": hashlib.sha256(Path(storage_path).read_bytes()).hexdigest(),
    }
    row = db.conn.execute(
        """INSERT INTO syllabus_documents
           (source_document_id, landing_page_url, document_url, title, subject, education_level,
            version_year, scope, body_text, page_count, extraction_method, extraction_error,
            metadata_json, collected_at)
           VALUES (?, ?, ?, ?, ?, 'primary', ?, 'primary', ?, ?, 'pdftotext', NULL, ?, ?)
           ON CONFLICT(document_url) DO UPDATE SET
             source_document_id=excluded.source_document_id,
             landing_page_url=excluded.landing_page_url, title=excluded.title,
             subject=excluded.subject, version_year=excluded.version_year,
             body_text=excluded.body_text, page_count=excluded.page_count,
             extraction_method=excluded.extraction_method, extraction_error=NULL,
             metadata_json=excluded.metadata_json, collected_at=excluded.collected_at
           RETURNING id""",
        (document_id, LANDING_PAGE_URL, item["url"], item["title"], item["subject"], item["version_year"],
         body_text, page_count, json.dumps(metadata), datetime.now(timezone.utc).isoformat()),
    ).fetchone()
    syllabus_id = str(row[0])
    db.conn.execute("DELETE FROM syllabus_chunks WHERE syllabus_document_id = ?", (syllabus_id,))
    for chunk in chunks:
        db.conn.execute(
            """INSERT INTO syllabus_chunks
               (syllabus_document_id, chunk_index, heading, page_start, page_end, content_text, token_count)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (syllabus_id, chunk["chunk_index"], chunk["heading"], chunk["page_start"], chunk["page_end"],
             chunk["content_text"], chunk["token_count"]),
        )
    return len(chunks)


def collect_moe_primary_syllabus(db: Database, fetcher: Fetcher) -> int:
    """Collect every PDF listed on MOE's primary syllabus landing page."""
    landing = fetcher.get(LANDING_PAGE_URL)
    items = _syllabus_links(landing.body)
    if not items:
        raise RuntimeError("MOE primary syllabus page did not expose any PDF links")
    print(f"moe-primary-syllabus: discovered {len(items)} PDF links", flush=True)
    written = 0
    for position, item in enumerate(items, start=1):
        document = fetcher.get(str(item["url"]))
        if b"%PDF-" not in document.body[:1024]:
            raise RuntimeError(f"MOE syllabus link did not return a PDF: {item['url']}")
        raw = db.conn.execute("SELECT storage_path FROM raw_documents WHERE id = ?", (document.id,)).fetchone()
        if raw is None:
            raise RuntimeError(f"raw PDF document was not retained: {item['url']}")
        chunks = _upsert_document(db, item, document.id, str(raw[0]))
        written += 1
        if position % 5 == 0 or position == len(items):
            print(f"moe-primary-syllabus: {position}/{len(items)} PDFs; latest chunks={chunks}", flush=True)
    analyse_moe_primary_syllabus(db)
    db.conn.commit()
    return written
