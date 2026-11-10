CREATE UNIQUE INDEX IF NOT EXISTS school_nsg_placements_competition_unique_idx
    ON school_nsg_placements(institution_id, competition_id, position);

INSERT INTO schema_migrations(version) VALUES ('012_schoolmatters_nsg_uniqueness') ON CONFLICT DO NOTHING;
