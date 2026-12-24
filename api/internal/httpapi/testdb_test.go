package httpapi

import (
	"context"
	"os"
	"regexp"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Integration tests write users, families and schools, so they only accept a
// database whose name says it is for tests (schooldb_test, not schooldb).
var testDatabaseName = regexp.MustCompile(`(^|[_-])test([_-]|$)`)

// openTestDatabase connects to the migrated database in TEST_DATABASE_URL and
// adds the synthetic schools the planning tests need. A missing URL is a
// failure, so that a run without a database cannot look like a full pass; use
// "go test -short" to leave the integration tests out on purpose.
func openTestDatabase(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		if testing.Short() {
			t.Skip("integration test left out by -short")
		}
		t.Fatal("TEST_DATABASE_URL is not configured; set it to a migrated throwaway database, or use -short")
	}
	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		t.Fatalf("parse TEST_DATABASE_URL: %v", err)
	}
	if name := config.ConnConfig.Database; !testDatabaseName.MatchString(name) {
		t.Fatalf("refusing to run against database %q: its name must contain the word \"test\", for example schooldb_test", name)
	}
	pool, err := pgxpool.NewWithConfig(context.Background(), config)
	if err != nil {
		t.Fatalf("create test database pool: %v", err)
	}
	if _, err := pool.Exec(context.Background(), seedTestSchools); err != nil {
		pool.Close()
		t.Fatalf("seed test schools (is the database migrated?): %v", err)
	}
	return pool
}

func TestTestDatabaseNameGuard(t *testing.T) {
	for name, allowed := range map[string]bool{
		"schooldb_test": true, "aeis_test_1f2e": true, "test": true,
		"schooldb": false, "bestschool": false, "aeis_ai_vectors": false, "latest": false, "contest_db": false, "": false,
	} {
		if got := testDatabaseName.MatchString(name); got != allowed {
			t.Errorf("database %q allowed = %v, want %v", name, got, allowed)
		}
	}
}

// Every number here is made up for tests. Three real school names are used
// because the tests resolve targets by name; their cut-offs are not real data.
// Running it again changes nothing.
const seedTestSchools = `
DO $$
DECLARE
	run_id bigint;
	document_id bigint;
BEGIN
	PERFORM pg_advisory_xact_lock(7236002);
	IF EXISTS (SELECT 1 FROM raw_documents WHERE url = 'https://example.test/synthetic-schools') THEN
		RETURN;
	END IF;
	INSERT INTO crawl_runs(source_id, collector, started_at, finished_at, status)
	SELECT id, 'synthetic-test-seed', now(), now(), 'succeeded' FROM sources WHERE slug = 'moe'
	RETURNING id INTO STRICT run_id;
	INSERT INTO raw_documents(run_id, url, retrieved_at, http_status, sha256, storage_path)
	VALUES (run_id, 'https://example.test/synthetic-schools', now(), 200, 'synthetic', 'synthetic')
	RETURNING id INTO document_id;

	CREATE TEMP TABLE seed_school(slug text, name text, gender text, cutoff int) ON COMMIT DROP;
	INSERT INTO seed_school VALUES
		('hwa-chong-institution', 'Hwa Chong Institution', 'BOYS'' SCHOOL', 6),
		('anglo-chinese-barker-road', 'Anglo-Chinese School (Barker Road)', 'BOYS'' SCHOOL', 9),
		('anglican-high', 'Anglican High School', 'CO-ED SCHOOL', 10),
		('synthetic-girls-one', 'Synthetic Girls School One', 'GIRLS'' SCHOOL', 8),
		('synthetic-secondary-one', 'Synthetic Secondary One', 'CO-ED SCHOOL', 8),
		('synthetic-secondary-two', 'Synthetic Secondary Two', 'CO-ED SCHOOL', 11),
		('synthetic-secondary-three', 'Synthetic Secondary Three', 'CO-ED SCHOOL', 13),
		('synthetic-secondary-four', 'Synthetic Secondary Four', 'CO-ED SCHOOL', 14),
		('synthetic-secondary-five', 'Synthetic Secondary Five', 'CO-ED SCHOOL', 17),
		('synthetic-secondary-six', 'Synthetic Secondary Six', 'CO-ED SCHOOL', 20);
	INSERT INTO institutions(slug, canonical_name, normalized_name, level)
	SELECT slug, name, lower(name), 'secondary' FROM seed_school;
	INSERT INTO institution_profiles(institution_id, gender, source_document_id, updated_at)
	SELECT i.id, s.gender, document_id, now() FROM seed_school s JOIN institutions i USING (slug);
	INSERT INTO admission_cutoffs(institution_id, academic_year, stage, programme, stream, affiliation, score_system, score_low, score_high, source_document_id)
	SELECT i.id, '2026', 'secondary', 'PG3', 'PG3', 'non-affiliated', 'PSLE_AL_OR_PROFILE', 4, s.cutoff, document_id
	FROM seed_school s JOIN institutions i USING (slug);
END $$;
`
