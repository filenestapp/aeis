CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS institutions_name_trgm_idx
ON institutions USING gin (canonical_name gin_trgm_ops);

CREATE OR REPLACE VIEW institution_latest_p1 AS
SELECT DISTINCT ON (institution_id, phase)
    institution_id, year, phase, vacancy, applicants, taken_up, total_vacancy, ballot_detail
FROM p1_registration
ORDER BY institution_id, phase, year DESC, id DESC;

INSERT INTO schema_migrations(version) VALUES ('002_search') ON CONFLICT DO NOTHING;

