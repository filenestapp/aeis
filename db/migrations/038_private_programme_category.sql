ALTER TABLE school_programmes
    DROP CONSTRAINT IF EXISTS school_programmes_category_check;

ALTER TABLE school_programmes
    ADD CONSTRAINT school_programmes_category_check
    CHECK (category IN ('moe', 'alp', 'llp', 'official'));

INSERT INTO schema_migrations(version) VALUES ('038_private_programme_category')
ON CONFLICT DO NOTHING;
