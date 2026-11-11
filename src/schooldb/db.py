from __future__ import annotations

import re
import unicodedata
from pathlib import Path

import psycopg


SOURCES = (
    ("moe", "MOE SchoolFinder / data.gov.sg", "https://www.moe.gov.sg/schoolfinder"),
    ("sgschooling", "SG Schooling", "https://sgschooling.com"),
    ("schlah", "SchLah", "https://schlah.com"),
    ("sgschoolkaki", "SGSchoolKaki", "https://sgschoolkaki.com"),
    ("nsg", "National School Games", "https://nsg.moe.edu.sg"),
    ("schoolmatters", "School Matters SG", "https://schoolmatters.sg"),
    ("data-gov-sg", "data.gov.sg / MOE", "https://data.gov.sg"),
    ("amity-official", "Amity Global Institute official website", "https://www.amitysingapore.sg"),
    ("private-official", "Private education institution official websites", "https://data.gov.sg"),
    ("onemap", "OneMap Singapore", "https://www.onemap.gov.sg"),
    ("institution-reconcile", "School identity reconciliation", "https://data.gov.sg"),
)


def normalize_name(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    value = value.lower().replace("&", " and ")
    value = re.sub(r"\b(primary|secondary|school|junior college|jc)\b", " ", value)
    return re.sub(r"[^a-z0-9]+", " ", value).strip()


def slugify(value: str) -> str:
    normalized = normalize_name(value)
    return re.sub(r"\s+", "-", normalized) or "institution"


class Connection:
    """Small compatibility layer while collectors move from SQLite to PostgreSQL."""

    def __init__(self, raw: psycopg.Connection):
        self.raw = raw

    def execute(self, query: str, params=None):
        query = self._postgres_sql(query)
        return self.raw.execute(query, params)

    def executemany(self, query: str, params_seq):
        query = self._postgres_sql(query)
        with self.raw.cursor() as cursor:
            return cursor.executemany(query, params_seq)

    def commit(self) -> None:
        self.raw.commit()

    def close(self) -> None:
        self.raw.close()

    @staticmethod
    def _postgres_sql(query: str) -> str:
        ignore_conflict = "INSERT OR IGNORE INTO" in query or "INSERT OR REPLACE INTO" in query
        query = query.replace("INSERT OR IGNORE INTO", "INSERT INTO")
        query = query.replace("INSERT OR REPLACE INTO", "INSERT INTO")
        query = query.replace("?", "%s")
        if ignore_conflict and "ON CONFLICT" not in query.upper():
            query = query.rstrip().rstrip(";") + " ON CONFLICT DO NOTHING"
        return query


class Database:
    def __init__(self, dsn: str):
        self.conn = Connection(psycopg.connect(dsn))

    def init(self, migrations_dir: Path = Path("db/migrations")) -> None:
        if not migrations_dir.is_dir():
            raise FileNotFoundError(f"migrations directory not found: {migrations_dir}")
        for migration in sorted(migrations_dir.glob("*.sql")):
            self.conn.raw.execute(migration.read_text())
        self.conn.commit()

    def source_id(self, slug: str) -> int:
        row = self.conn.execute("SELECT id FROM sources WHERE slug = ?", (slug,)).fetchone()
        if row is None:
            raise KeyError(f"unknown source: {slug}")
        return int(row[0])

    def _profile_alias_target(self, institution_id: int) -> int:
        """Return the current institution for a reconciled source alias."""
        row = self.conn.execute(
            """SELECT extra_json->>'profileAliasOf'
               FROM institution_profiles WHERE institution_id = ?""",
            (institution_id,),
        ).fetchone()
        if not row or not row[0]:
            return institution_id
        try:
            return int(row[0])
        except (TypeError, ValueError):
            return institution_id

    def institution(self, name: str, level: str, source: str, source_key: str | None = None,
                    moe_code: str | None = None) -> int:
        source_id = self.source_id(source)
        if source_key:
            keyed = self.conn.execute(
                "SELECT institution_id FROM institution_aliases WHERE source_id = ? AND source_key = ?",
                (source_id, source_key),
            ).fetchone()
            if keyed:
                return self._profile_alias_target(int(keyed[0]))
        # Sources reuse one short name across levels ("Admiralty" is both a
        # primary and a secondary school on sgschooling), so an alias only
        # counts when it points at an institution of a compatible level.
        alias = self.conn.execute(
            """SELECT a.institution_id FROM institution_aliases a
               JOIN institutions i ON i.id = a.institution_id
               WHERE a.source_id = ? AND a.alias = ? AND (i.level = ? OR i.level = 'mixed')""",
            (source_id, name, level),
        ).fetchone()
        if alias:
            return self._profile_alias_target(int(alias[0]))
        normalized = normalize_name(name)
        row = self.conn.execute(
            "SELECT id FROM institutions WHERE normalized_name = ? AND level = ?",
            (normalized, level),
        ).fetchone()
        if row is None and source != "moe":
            row = self.conn.execute(
                "SELECT id FROM institutions WHERE normalized_name = ? AND level = 'mixed'",
                (normalized,),
            ).fetchone()
        if row:
            institution_id = self._profile_alias_target(int(row[0]))
        else:
            base_slug = slugify(name)
            slug = base_slug
            suffix = 2
            while self.conn.execute("SELECT 1 FROM institutions WHERE slug = ?", (slug,)).fetchone():
                slug = f"{base_slug}-{suffix}"
                suffix += 1
            row = self.conn.execute(
                """INSERT INTO institutions(slug, canonical_name, normalized_name, level, moe_school_code)
                   VALUES (?, ?, ?, ?, ?) RETURNING id""",
                (slug, name, normalized, level, moe_code),
            ).fetchone()
            institution_id = int(row[0])
        self.conn.execute(
            "INSERT OR IGNORE INTO institution_aliases(institution_id, source_id, alias, source_key) VALUES (?, ?, ?, ?)",
            (institution_id, source_id, name, source_key),
        )
        return institution_id

    def official_institution(self, name: str, level: str | None = None) -> int:
        """Resolve a current MOE school without creating a duplicate institution."""
        exact = self.conn.execute(
            "SELECT i.id FROM institutions i WHERE lower(i.canonical_name) = lower(?)",
            (name.strip(),),
        ).fetchall()
        if len(exact) == 1:
            return int(exact[0][0])

        normalized = normalize_name(name)
        if level:
            matched = self.conn.execute(
                """SELECT i.id FROM institutions i
                   WHERE i.normalized_name = ? AND i.level = ?""",
                (normalized, level),
            ).fetchall()
            if not matched:
                matched = self.conn.execute(
                    "SELECT i.id FROM institutions i WHERE i.normalized_name = ? AND i.level = 'mixed'",
                    (normalized,),
                ).fetchall()
        else:
            matched = self.conn.execute(
                "SELECT i.id FROM institutions i WHERE i.normalized_name = ?",
                (normalized,),
            ).fetchall()
        if len(matched) != 1:
            raise ValueError(f"cannot uniquely match MOE school {name!r} at level {level!r}")
        return int(matched[0][0])

    def close(self) -> None:
        self.conn.commit()
        self.conn.close()
