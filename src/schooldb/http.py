from __future__ import annotations

import hashlib
import json
import time
from http.cookiejar import CookieJar
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from .db import Database


USER_AGENT = "sg-school-db/0.1 (research collector; respectful rate limiting)"


@dataclass(frozen=True)
class Document:
    id: int
    url: str
    body: bytes
    content_type: str


class Fetcher:
    def __init__(self, db: Database, raw_dir: Path, run_id: int, delay: float = 1.0,
                 user_agent: str = USER_AGENT):
        self.db = db
        self.raw_dir = raw_dir
        self.run_id = run_id
        self.delay = delay
        self.user_agent = user_agent
        self._last_fetch = 0.0
        self._opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))

    def get(self, url: str, *, record_url: str | None = None,
            headers: dict[str, str] | None = None, timeout: float = 60) -> Document:
        request_headers = {"User-Agent": self.user_agent}
        if headers:
            request_headers.update(headers)
        return self._request(urllib.request.Request(url, headers=request_headers), record_url or url, timeout)

    def post_json(self, url: str, payload: dict, headers: dict[str, str] | None = None,
                  record_url: str | None = None, timeout: float = 60) -> Document:
        request_headers = {"User-Agent": self.user_agent, "Content-Type": "application/json; charset=utf-8"}
        if headers:
            request_headers.update(headers)
        request = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=request_headers, method="POST")
        return self._request(request, record_url or url, timeout)

    def _request(self, request: urllib.request.Request, record_url: str, timeout: float = 60) -> Document:
        wait = self.delay - (time.monotonic() - self._last_fetch)
        if wait > 0:
            time.sleep(wait)
        try:
            with self._opener.open(request, timeout=timeout) as response:
                body = response.read()
                status = response.status
                content_type = response.headers.get("Content-Type", "")
        finally:
            # Count failed responses (including 403/browser challenges) for
            # rate limiting as well; otherwise a best-effort retry loop could
            # accidentally send a burst after an upstream rejection.
            self._last_fetch = time.monotonic()
        digest = hashlib.sha256(body).hexdigest()
        looks_like_json = body.lstrip().startswith((b"{", b"["))
        suffix = ".json" if "json" in content_type or looks_like_json else ".pdf" if (
            "pdf" in content_type or b"%PDF-" in body[:1024]
        ) else ".html"
        path = self.raw_dir / f"{digest}{suffix}"
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists():
            path.write_bytes(body)
        cur = self.db.conn.execute(
            """INSERT INTO raw_documents
               (run_id, url, retrieved_at, http_status, content_type, sha256, storage_path)
               VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id""",
            (self.run_id, record_url, datetime.now(timezone.utc).isoformat(), status,
             content_type, digest, str(path)),
        )
        return Document(int(cur.fetchone()[0]), record_url, body, content_type)
