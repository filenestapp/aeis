"""Run the migration, backup and restore-check scripts against scratch databases.

TEST_DATABASE_ADMIN_URL names any database on a throwaway server whose role may
create databases. TEST_RAG_DATABASE_ADMIN_URL is the same for a server that has
pgvector, and defaults to the first one. Every database used here is created
and dropped by the test that needs it.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import uuid
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import psycopg
import pytest

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "db/migrations"
RAG_MIGRATIONS = ROOT / "db/rag-migrations"
ADMIN_URL = os.getenv("TEST_DATABASE_ADMIN_URL")
RAG_ADMIN_URL = os.getenv("TEST_RAG_DATABASE_ADMIN_URL") or ADMIN_URL

pytestmark = pytest.mark.skipif(not ADMIN_URL, reason="TEST_DATABASE_ADMIN_URL is not configured")


@pytest.fixture
def make_database():
    created = []

    def make(admin_url: str = ADMIN_URL) -> str:
        name = f"aeis_test_{uuid.uuid4().hex[:12]}"
        with psycopg.connect(admin_url, autocommit=True) as conn:
            conn.execute(f"CREATE DATABASE {name} TEMPLATE template0")
        created.append((admin_url, name))
        return urlunsplit(urlsplit(admin_url)._replace(path=f"/{name}"))

    yield make
    for admin_url, name in created:
        with psycopg.connect(admin_url, autocommit=True) as conn:
            conn.execute(f"DROP DATABASE {name} WITH (FORCE)")


def run(script: str, *args: str, **env: str) -> subprocess.CompletedProcess:
    return subprocess.run(["sh", str(ROOT / "db" / script), *args], env={**os.environ, **env},
                          text=True, capture_output=True, timeout=120)


def migrate(url: str, directory: Path, *args: str) -> subprocess.CompletedProcess:
    return run("migrate.sh", *args, DATABASE_URL=url, MIGRATIONS_DIR=str(directory))


def ok(result: subprocess.CompletedProcess) -> str:
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout


def refused(result: subprocess.CompletedProcess, message: str) -> None:
    assert result.returncode != 0, result.stdout
    assert message in result.stderr


def rows(url: str, query: str) -> list[tuple]:
    with psycopg.connect(url) as conn:
        return conn.execute(query).fetchall()


def write(directory: Path, name: str, sql: str) -> Path:
    directory.mkdir(exist_ok=True)
    path = directory / name
    path.write_text(sql + f"\nINSERT INTO schema_migrations(version) VALUES ('{path.stem}') ON CONFLICT DO NOTHING;\n")
    return path


@pytest.fixture
def small(tmp_path: Path) -> Path:
    directory = tmp_path / "migrations"
    write(directory, "001_a.sql", "CREATE TABLE a(id int);")
    write(directory, "002_b.sql", "INSERT INTO a VALUES (1);")
    return directory


def apply_untracked(url: str, files: list[Path], ledger: str = "schema_migrations") -> None:
    """Recreate a database migrated before file names and checksums were kept."""
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(f"CREATE TABLE {ledger}(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())")
        for path in files:
            conn.execute(path.read_text())


def test_all_migrations_apply_once_on_a_fresh_database(make_database):
    url = make_database()
    files = sorted(path.name for path in MIGRATIONS.glob("*.sql"))
    assert f"applied {len(files)} migration(s)" in ok(migrate(url, MIGRATIONS))
    recorded = rows(url, "SELECT filename, length(checksum), applied_at FROM schema_migrations ORDER BY filename COLLATE \"C\"")
    assert [(name, size) for name, size, _ in recorded] == [(name, 64) for name in files]
    assert "up to date" in ok(migrate(url, MIGRATIONS))
    assert rows(url, "SELECT filename, length(checksum), applied_at FROM schema_migrations ORDER BY filename COLLATE \"C\"") == recorded


def test_rag_migrations_apply_once_on_a_fresh_database(make_database):
    url = make_database(RAG_ADMIN_URL)
    env = {"RAG_DATABASE_URL": url, "RAG_MIGRATIONS_DIR": str(RAG_MIGRATIONS)}
    assert "applied 2 migration(s)" in ok(run("rag-migrate.sh", **env))
    assert "up to date" in ok(run("rag-migrate.sh", **env))
    assert rows(url, "SELECT count(*) FROM rag_schema_migrations WHERE length(checksum) = 64") == [(2,)]


def test_only_new_files_run(make_database, small):
    url = make_database()
    ok(migrate(url, small))
    write(small, "003_c.sql", "INSERT INTO a VALUES (3);")
    assert "applied 1 migration(s)" in ok(migrate(url, small))
    assert rows(url, "SELECT id FROM a ORDER BY id") == [(1,), (3,)]


def test_failure_rolls_the_file_back_and_stops(make_database, small):
    url = make_database()
    write(small, "003_bad.sql", "INSERT INTO a VALUES (3); SELECT 1/0;")
    write(small, "004_later.sql", "INSERT INTO a VALUES (4);")
    refused(migrate(url, small), "division by zero")
    assert rows(url, "SELECT id FROM a") == [(1,)]
    assert rows(url, "SELECT version FROM schema_migrations ORDER BY 1") == [("001_a",), ("002_b",)]
    write(small, "003_bad.sql", "INSERT INTO a VALUES (3);")
    assert "applied 2 migration(s)" in ok(migrate(url, small))


def test_changed_file_is_refused_before_anything_runs(make_database, small):
    url = make_database()
    ok(migrate(url, small))
    write(small, "002_b.sql", "INSERT INTO a VALUES (2);")
    write(small, "003_c.sql", "INSERT INTO a VALUES (3);")
    refused(migrate(url, small), "002_b.sql")
    refused(migrate(url, small, "baseline", "--through", "003_c.sql"), "002_b.sql")
    assert rows(url, "SELECT id FROM a") == [(1,)]


def test_file_with_its_own_transaction_is_recorded(make_database, small):
    url = make_database()
    (small / "003_own.sql").write_text(
        "BEGIN;\nINSERT INTO a VALUES (3);\nINSERT INTO schema_migrations(version) VALUES ('003_own');\nCOMMIT;\n")
    result = migrate(url, small)
    ok(result)
    assert "WARNING" not in result.stderr
    assert rows(url, "SELECT length(checksum) FROM schema_migrations WHERE version = '003_own'") == [(64,)]
    assert "up to date" in ok(migrate(url, small))


def test_concurrent_run_is_refused(make_database, small):
    url = make_database()
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute("SELECT pg_advisory_lock(7236001)")
        refused(migrate(url, small), "another migration run holds the lock")
    ok(migrate(url, small))


def test_baseline_of_a_database_shaped_like_production(make_database):
    """Everything through 058 applied without checksums; 059 not applied."""
    url = make_database()
    files = sorted(MIGRATIONS.glob("*.sql"))
    last = MIGRATIONS / "058_fix_swapped_cca_columns.sql"
    done = files[: files.index(last) + 1]
    apply_untracked(url, done)
    before = dict(rows(url, "SELECT version, applied_at FROM schema_migrations"))

    refused(migrate(url, MIGRATIONS), "baseline --through FILE")
    assert "untracked  020_identity_family.sql" in ok(migrate(url, MIGRATIONS, "status"))
    assert not rows(url, "SELECT 1 FROM information_schema.columns WHERE table_name='schema_migrations' AND column_name='checksum'")

    refused(migrate(url, MIGRATIONS, "baseline", "--through", files[-1].name), "059_school_follows.sql")
    assert f"baselined {len(done)} migration(s)" in ok(migrate(url, MIGRATIONS, "baseline", "--through", last.name))
    assert dict(rows(url, "SELECT version, applied_at FROM schema_migrations")) == before
    assert rows(url, "SELECT to_regclass('school_follows')") == [(None,)]

    output = ok(migrate(url, MIGRATIONS))
    assert f"applied {len(files) - len(done)} migration(s)" in output
    assert "020_identity_family" not in output
    assert rows(url, "SELECT to_regclass('school_follows') IS NOT NULL") == [(True,)]


def test_baseline_is_never_implicit(make_database, small):
    url = make_database()
    refused(migrate(url, small, "baseline"), "--through FILE")
    refused(migrate(url, small, "baseline", "--through", "002_b.sql"), "no tables")
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute("CREATE TABLE a(id int)")
    refused(migrate(url, small), "no migration history")
    refused(migrate(url, small, "baseline", "--through", "001_a.sql"), "no record of ever running")
    ok(migrate(url, small, "baseline", "--through", "001_a.sql", "--allow-unrecorded"))
    assert "applied 1 migration(s)" in ok(migrate(url, small))
    assert rows(url, "SELECT id FROM a") == [(1,)]


@pytest.mark.parametrize("kind", ["main", "rag"])
def test_backup_restores_with_matching_counts(make_database, tmp_path, kind):
    admin_url = ADMIN_URL if kind == "main" else RAG_ADMIN_URL
    url = make_database(admin_url)
    if kind == "main":
        ok(migrate(url, MIGRATIONS))
    else:
        ok(run("rag-migrate.sh", RAG_DATABASE_URL=url, RAG_MIGRATIONS_DIR=str(RAG_MIGRATIONS)))
    databases = "SELECT datname FROM pg_database WHERE datname LIKE 'restore_check_%'"
    existing = rows(admin_url, databases)

    dump = Path(ok(run("backup.sh", str(tmp_path / "out"), kind, DATABASE_URL=url)).strip())
    assert sorted(path.suffix for path in dump.parent.iterdir()) == [".counts", ".dump", ".sha256"]
    assert dump.stat().st_mode & 0o077 == 0
    tables = rows(url, "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")[0][0]
    assert f"restore verified: {tables} tables" in ok(run("restore-check.sh", str(dump), RESTORE_ADMIN_URL=admin_url))
    assert rows(admin_url, databases) == existing


def test_restore_check_detects_wrong_counts_and_damage(make_database, small, tmp_path):
    url = make_database()
    ok(migrate(url, small))
    dump = Path(ok(run("backup.sh", str(tmp_path / "out"), "main", DATABASE_URL=url)).strip())
    counts = dump.with_suffix(".counts")
    counts.write_text(counts.read_text().replace("public.a\t1", "public.a\t2"))
    failed = run("restore-check.sh", str(dump), RESTORE_ADMIN_URL=ADMIN_URL)
    refused(failed, "row counts differ")
    kept = failed.stderr.split("kept database ")[1].split()[0]
    with psycopg.connect(ADMIN_URL, autocommit=True) as conn:
        conn.execute(f"DROP DATABASE {kept}")
    with dump.open("ab") as file:
        file.write(b"x")
    refused(run("restore-check.sh", str(dump), RESTORE_ADMIN_URL=ADMIN_URL), "checksum mismatch")


def test_failed_backup_leaves_no_files(make_database, small, tmp_path):
    url = make_database()
    ok(migrate(url, small))
    tools = tmp_path / "bin"
    tools.mkdir()
    (tools / "pg_dump").write_text("#!/bin/sh\nexit 1\n")
    (tools / "pg_dump").chmod(0o755)
    path = f"{tools}{os.pathsep}{os.environ['PATH']}"
    assert shutil.which("pg_dump", path=path) == str(tools / "pg_dump")
    refused(run("backup.sh", str(tmp_path / "out"), "main", DATABASE_URL=url, PATH=path), "pg_dump failed")
    assert list((tmp_path / "out").iterdir()) == []
