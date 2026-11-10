-- Keep privacy jobs traceable after a family is scrubbed or soft-deleted.
ALTER TABLE data_jobs
    ALTER COLUMN family_id DROP NOT NULL;

ALTER TABLE data_jobs
    DROP CONSTRAINT IF EXISTS data_jobs_family_id_fkey;

ALTER TABLE data_jobs
    ADD CONSTRAINT data_jobs_family_id_fkey
    FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE SET NULL;

INSERT INTO schema_migrations(version) VALUES ('035_family_data_jobs')
ON CONFLICT DO NOTHING;
