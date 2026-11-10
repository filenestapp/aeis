from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse

from ..db import Database
from ..http import Fetcher
from ..parsers import soup


SOURCE = "private-official"
MAX_LINKS_PER_GROUP = 24
LINK_GROUPS = ("programme", "admission", "contact", "about")


def _website_url(value: object) -> str:
    url = str(value or "").strip()
    if not url:
        return ""
    if not url.startswith(("http://", "https://")):
        url = f"https://{url}"
    return url


def _clean_text(value: object) -> str:
    return " ".join(str(value or "").split())


def _meta_description(page) -> str:
    for selector in (
        'meta[name="description"]',
        'meta[property="og:description"]',
        'meta[name="twitter:description"]',
    ):
        node = page.select_one(selector)
        if node and node.get("content"):
            return _clean_text(node.get("content"))
    return ""


def _jsonld_objects(value: object):
    if isinstance(value, list):
        for item in value:
            yield from _jsonld_objects(item)
    elif isinstance(value, dict):
        yield value
        for key in ("@graph", "mainEntity", "mainEntityOfPage", "itemListElement"):
            if key in value:
                yield from _jsonld_objects(value[key])


def _jsonld_profile(page) -> dict[str, str]:
    profile: dict[str, str] = {}
    for node in page.select('script[type="application/ld+json"]'):
        try:
            payload = json.loads(node.string or node.get_text())
        except (TypeError, json.JSONDecodeError):
            continue
        for item in _jsonld_objects(payload):
            item_type = str(item.get("@type") or "").lower()
            if not any(token in item_type for token in ("organization", "school", "college", "educational")):
                continue
            for field in ("telephone", "email", "description"):
                if not profile.get(field) and item.get(field):
                    profile[field] = _clean_text(item[field])
            address = item.get("address")
            if isinstance(address, dict):
                address_text = " ".join(
                    _clean_text(address.get(key))
                    for key in ("streetAddress", "postalCode", "addressLocality")
                    if address.get(key)
                )
                if address_text and not profile.get("address"):
                    profile["address"] = address_text
    return profile


def _path_label(url: str) -> str:
    path = urlparse(url).path.rstrip("/").split("/")[-1]
    label = re.sub(r"[-_]+", " ", path)
    return label.title() if label else "Official information"


def _same_site(url: str, base_url: str) -> bool:
    hostname = (urlparse(url).hostname or "").lower().rstrip(".")
    base_hostname = (urlparse(base_url).hostname or "").lower().rstrip(".")
    return bool(hostname and base_hostname and (hostname == base_hostname or hostname.endswith(f".{base_hostname}")))


def _link_groups(page, final_url: str) -> dict[str, list[dict[str, str]]]:
    groups = {group: [] for group in LINK_GROUPS}
    seen: dict[str, set[str]] = {group: set() for group in LINK_GROUPS}
    for anchor in page.select("a[href]"):
        href = urljoin(final_url, str(anchor.get("href") or "").strip())
        if urlparse(href).scheme not in ("http", "https") or not _same_site(href, final_url):
            continue
        if urlparse(href).path.rstrip("/") == urlparse(final_url).path.rstrip("/"):
            continue
        label = _clean_text(anchor.get_text(" ", strip=True)) or _path_label(href)
        haystack = f"{label} {href}".lower()
        if any(token in haystack for token in ("career", "vacanc", "job", "privacy", "cookie", "terms", "news", "event")):
            continue
        if any(token in haystack for token in ("course", "program", "programme", "academic", "study", "studies", "diploma", "degree", "certificate", "training", "class")):
            group = "programme"
        elif any(token in haystack for token in ("admission", "apply", "enrol", "enroll", "intake", "entry requirement")):
            group = "admission"
        elif any(token in haystack for token in ("contact", "enquir", "location", "visit")):
            group = "contact"
        elif any(token in haystack for token in ("about", "accredit", "edutrust", "recognition")):
            group = "about"
        else:
            continue
        normalized = href.rstrip("/")
        if normalized in seen[group] or len(groups[group]) >= MAX_LINKS_PER_GROUP:
            continue
        seen[group].add(normalized)
        groups[group].append({"label": label, "url": normalized})
    return groups


def _official_payload(body: bytes, final_url: str) -> dict[str, object]:
    page = soup(body)
    title = _clean_text(page.title.get_text(" ", strip=True) if page.title else "")
    profile = _jsonld_profile(page)
    groups = _link_groups(page, final_url)
    payload: dict[str, object] = {
        "officialWebsiteTitle": title,
        "officialWebsiteDescription": _meta_description(page) or profile.get("description", ""),
        "officialWebsiteFinalUrl": final_url,
        "officialWebsiteStatus": "ok",
        "officialWebsiteCheckedAt": datetime.now(timezone.utc).date().isoformat(),
    }
    if profile.get("telephone"):
        payload["officialTelephone"] = profile["telephone"]
    if profile.get("email"):
        payload["officialEmail"] = profile["email"]
    if profile.get("address"):
        payload["officialAddress"] = profile["address"]
    for group, links in groups.items():
        if links:
            payload[f"official{group.title()}Links"] = links
    return payload


def _merge_links(existing: object, current: object) -> list[dict[str, str]]:
    merged: list[dict[str, str]] = []
    seen: set[str] = set()
    for value in (existing, current):
        if not isinstance(value, list):
            continue
        for item in value:
            if not isinstance(item, dict) or not item.get("url"):
                continue
            url = str(item["url"])
            if url in seen:
                continue
            seen.add(url)
            merged.append({"label": _clean_text(item.get("label")) or _path_label(url), "url": url})
    return merged[:MAX_LINKS_PER_GROUP]


def _save_payload(db: Database, institution_id: int, payload: dict[str, object]) -> None:
    row = db.conn.execute(
        """SELECT extra_json, phone, email, website, source_document_id
           FROM institution_profiles WHERE institution_id = ?""",
        (institution_id,),
    ).fetchone()
    if row is None:
        return
    try:
        extra = json.loads(row[0]) if row[0] else {}
    except (TypeError, json.JSONDecodeError):
        extra = {}
    if not isinstance(extra, dict):
        extra = {}
    if payload.get("officialWebsiteStatus") == "ok":
        extra.pop("officialWebsiteError", None)
    for key, value in payload.items():
        if key.endswith("Links"):
            extra[key] = _merge_links(extra.get(key), value)
        else:
            extra[key] = value
    phone = row[1] or payload.get("officialTelephone")
    email = row[2] or payload.get("officialEmail")
    website = row[3] or payload.get("officialWebsiteFinalUrl")
    db.conn.execute(
        """UPDATE institution_profiles
           SET phone=?, email=?, website=?, extra_json=?, updated_at=now()
           WHERE institution_id=?""",
        (phone, email, website, json.dumps(extra, ensure_ascii=False), institution_id),
    )


def collect_private_official(db: Database, fetcher: Fetcher, limit: int | None = None) -> int:
    """Enrich private institution profiles from their public official homepages."""
    rows = db.conn.execute(
        """SELECT i.id, p.website
           FROM institutions i JOIN institution_profiles p ON p.institution_id=i.id
           WHERE i.level='private'
           ORDER BY i.canonical_name""",
    ).fetchall()
    targets = rows[:max(0, limit)] if limit is not None else rows
    checked = 0
    fetch_cache: dict[str, tuple[bytes | None, int | None, str]] = {}
    for institution_id, website in targets:
        url = _website_url(website)
        if not url:
            _save_payload(db, int(institution_id), {
                "officialWebsiteStatus": "not_listed",
                "officialWebsiteCheckedAt": datetime.now(timezone.utc).date().isoformat(),
            })
            checked += 1
            continue
        payload: dict[str, object]
        error_code = ""
        candidates = (url, url.replace("https://", "http://", 1)) if url.startswith("https://") else (url,)
        fetched = False
        for candidate in candidates:
            cached = fetch_cache.get(candidate)
            if cached is not None:
                body, document_id, cached_error = cached
                if body is None:
                    error_code = cached_error
                    if candidate == url and not any(
                        token in f"{error_code}".lower()
                        for token in ("ssl", "certificate", "tls")
                    ):
                        break
                    continue
                payload = _official_payload(body, candidate)
                payload["officialWebsiteDocumentId"] = document_id
                fetched = True
                break
            try:
                document = fetcher.get(candidate, timeout=12)
                fetch_cache[candidate] = (document.body, document.id, "")
                final_url = document.url
                payload = _official_payload(document.body, final_url)
                payload["officialWebsiteDocumentId"] = document.id
                fetched = True
                break
            except Exception as exc:
                error_code = type(exc).__name__
                fetch_cache[candidate] = (None, None, error_code)
                if candidate == url and not any(
                    token in f"{error_code} {exc}".lower()
                    for token in ("ssl", "certificate", "tls")
                ):
                    break
        if not fetched:
            payload = {
                "officialWebsiteStatus": "unreachable",
                "officialWebsiteError": error_code,
                "officialWebsiteCheckedAt": datetime.now(timezone.utc).date().isoformat(),
            }
        _save_payload(db, int(institution_id), payload)
        checked += 1
    return checked
