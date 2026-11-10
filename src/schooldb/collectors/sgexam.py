from __future__ import annotations

import hashlib
import re
import shutil
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse

from ..db import Database
from ..http import Fetcher
from ..parsers import soup


BASE_URL = "https://sgexam.com"
PAPER_PATH = re.compile(r"^/(?:subject/[^/]+|level/primary-[1-6])/[^/]+/?$")
CATEGORIES = {
    6: ("english", "maths", "science", "chinese", "higher-chinese"),
    5: ("english", "maths", "science", "chinese", "higher-chinese"),
    4: ("english", "maths", "science", "chinese", "higher-chinese"),
    3: ("english", "maths", "science", "chinese", "higher-chinese"),
    2: ("english", "maths", "chinese", "higher-chinese"),
    1: ("english", "maths", "chinese", "higher-chinese"),
}
ASSESSMENT_TYPES = (
    "End Of Year Exam",
    "Semestral Assessment",
    "Term 1 Review",
    "Term 2 Review",
    "Term 3 Review",
    "Term 4 Review",
    "Topical Revision",
    "Topical Review",
    "Prelim Exam",
    "Prelim",
    "Weighted Assessment",
    "Non Weighted Assessment",
    "Mid Year Practice Paper",
    "Mid Year",
    "Term Assessment",
    "Term Review",
    "Class Test",
    "Bite Sized Assessment",
    "Timed Practice",
    "Revision",
    "Review",
    "Quiz",
    "Test",
    "EOY",
    "Practice",
)
DOWNLOAD_HOSTS = {"drive.google.com", "drive.usercontent.google.com"}
MIN_FREE_BYTES = 8 * 1024 ** 3


def _metadata(title: str) -> tuple[int | None, str | None, str | None]:
    cleaned = title.removesuffix(".pdf").strip()
    match = re.search(r"(20\d{2})-P\d+-[^-]+-(.+)$", cleaned, re.IGNORECASE)
    if match is None:
        return None, None, None
    year, remainder = int(match.group(1)), match.group(2).strip()
    for assessment_type in ASSESSMENT_TYPES:
        if remainder.lower().startswith(assessment_type.lower()):
            provider = remainder[len(assessment_type):].lstrip(" -").strip() or None
            numbered_provider = re.match(r"^(\d+)\s*[-–]\s*(.+)$", provider or "")
            if numbered_provider:
                assessment_type = f"{assessment_type} {numbered_provider.group(1)}"
                provider = numbered_provider.group(2).strip()
            provider = re.sub(r"^\(mock\)\s*[-–]\s*", "", provider or "", flags=re.IGNORECASE).strip() or None
            return year, assessment_type, provider
    abbreviated = re.match(
        r"^(CA|SA|WA|TA|MA|RA)\s*(\d*)\s*(?:[-–]\s*|\s+)(.+)$",
        remainder,
        re.IGNORECASE,
    )
    if abbreviated:
        assessment = f"{abbreviated.group(1).upper()}{abbreviated.group(2)}"
        provider = re.sub(r"^Solution\s*[-–]\s*", "", abbreviated.group(3), flags=re.IGNORECASE).strip()
        return year, assessment, provider or None
    return year, None, remainder or None


def _papers(body: bytes, level: int, subject: str):
    for link in soup(body).select("a[href]"):
        url = urljoin(BASE_URL, str(link["href"]))
        if urlparse(url).netloc != "sgexam.com" or not PAPER_PATH.match(urlparse(url).path):
            continue
        title = link.get_text(" ", strip=True)
        if not title:
            continue
        year, assessment_type, provider = _metadata(title)
        yield {
            "title": title,
            "url": url,
            "level": level,
            "subject": subject.replace("-", " ").title(),
            "year": year,
            "assessment_type": assessment_type,
            "provider": provider,
        }


def _download_link(body: bytes, article_url: str) -> str | None:
    """Return the first publicly linked PDF download without guessing protected URLs."""
    for link in soup(body).select("main a[href], article a[href], a[href]"):
        url = urljoin(article_url, str(link["href"]))
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        if host in DOWNLOAD_HOSTS and parsed.path in {"/uc", "/download"}:
            return url
        if host == "sgexam.com" and parsed.path.lower().endswith(".pdf"):
            return url
    return None


def _record_file(
    db: Database,
    paper_id: int,
    *,
    status: str,
    article_document_id: int | None = None,
    download_document_id: int | None = None,
    download_url: str | None = None,
    local_path: str | None = None,
    sha256: str | None = None,
    byte_size: int | None = None,
    content_type: str | None = None,
    error: str | None = None,
) -> None:
    completed_at = datetime.now(timezone.utc).isoformat() if status == "complete" else None
    db.conn.execute(
        """INSERT INTO practice_paper_files
           (practice_paper_id, article_document_id, download_document_id, download_url, local_path,
            sha256, byte_size, content_type, download_status, download_error, attempted_at, downloaded_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, now(), ?)
           ON CONFLICT(practice_paper_id) DO UPDATE SET
             article_document_id=excluded.article_document_id,
             download_document_id=excluded.download_document_id,
             download_url=excluded.download_url, local_path=excluded.local_path,
             sha256=excluded.sha256, byte_size=excluded.byte_size, content_type=excluded.content_type,
             download_status=excluded.download_status, download_error=excluded.download_error,
             attempted_at=excluded.attempted_at, downloaded_at=excluded.downloaded_at""",
        (paper_id, article_document_id, download_document_id, download_url, local_path, sha256,
         byte_size, content_type, status, error, completed_at),
    )


def _available_bytes(path) -> int:
    return shutil.disk_usage(path).free


def collect_sgexam_pdfs(db: Database, fetcher: Fetcher, limit: int | None = None) -> int:
    """Download every directly public paper, preserving resumable per-paper state."""
    fetcher.raw_dir.mkdir(parents=True, exist_ok=True)
    rows = db.conn.execute(
        """SELECT p.id, p.paper_url
           FROM practice_papers p
           LEFT JOIN practice_paper_files f ON f.practice_paper_id = p.id
           WHERE f.id IS NULL OR f.download_status IN ('pending', 'failed')
           ORDER BY p.id"""
    ).fetchall()
    if limit is not None:
        rows = rows[:limit]

    downloaded = 0
    total = len(rows)
    for position, (paper_id, article_url) in enumerate(rows, start=1):
        if _available_bytes(fetcher.raw_dir) < MIN_FREE_BYTES:
            raise RuntimeError(
                f"download paused: less than {MIN_FREE_BYTES // 1024 ** 3} GiB free at {fetcher.raw_dir}"
            )
        article_document_id = None
        try:
            article = fetcher.get(str(article_url))
            article_document_id = article.id
            download_url = _download_link(article.body, str(article_url))
            if download_url is None:
                _record_file(db, int(paper_id), status="unavailable", article_document_id=article_document_id,
                             error="no directly public PDF link found on article")
                db.conn.commit()
                continue

            document = fetcher.get(download_url)
            if b"%PDF-" not in document.body[:1024]:
                _record_file(db, int(paper_id), status="not_pdf", article_document_id=article_document_id,
                             download_document_id=document.id, download_url=download_url,
                             content_type=document.content_type, error="download response is not a PDF")
                db.conn.commit()
                continue

            raw = db.conn.execute(
                "SELECT storage_path FROM raw_documents WHERE id = ?", (document.id,)
            ).fetchone()
            _record_file(
                db, int(paper_id), status="complete", article_document_id=article_document_id,
                download_document_id=document.id, download_url=download_url, local_path=str(raw[0]),
                sha256=hashlib.sha256(document.body).hexdigest(), byte_size=len(document.body),
                content_type=document.content_type,
            )
            db.conn.commit()
            downloaded += 1
        except (HTTPError, URLError, TimeoutError) as exc:
            _record_file(db, int(paper_id), status="failed", article_document_id=article_document_id,
                         error=f"{type(exc).__name__}: {exc}")
            db.conn.commit()
        if position % 50 == 0 or position == total:
            free_gib = _available_bytes(fetcher.raw_dir) / 1024 ** 3
            print(f"sgexam-pdfs: {position}/{total}; complete this run={downloaded}; free={free_gib:.1f} GiB", flush=True)
    return downloaded


def collect_sgexam_papers(db: Database, fetcher: Fetcher) -> int:
    written = 0
    for level, subjects in CATEGORIES.items():
        for subject in subjects:
            document = fetcher.get(f"{BASE_URL}/primary-{level}-{subject}/")
            for paper in _papers(document.body, level, subject):
                db.conn.execute(
                    """INSERT INTO practice_papers
                       (title, paper_url, primary_level, subject, paper_year, assessment_type, provider, source_document_id)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(paper_url) DO UPDATE SET
                         title=excluded.title, primary_level=excluded.primary_level, subject=excluded.subject,
                         paper_year=excluded.paper_year, assessment_type=excluded.assessment_type,
                         provider=excluded.provider, source_document_id=excluded.source_document_id,
                         collected_at=now()""",
                    (paper["title"], paper["url"], paper["level"], paper["subject"], paper["year"],
                     paper["assessment_type"], paper["provider"], document.id),
                )
                written += 1
            db.conn.commit()
    return written
