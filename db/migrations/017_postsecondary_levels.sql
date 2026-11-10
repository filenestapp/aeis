ALTER TABLE institutions DROP CONSTRAINT IF EXISTS institutions_level_check;
ALTER TABLE institutions ADD CONSTRAINT institutions_level_check
CHECK (level IN (
    'primary', 'secondary', 'jc', 'polytechnic', 'university', 'preschool', 'arts', 'ite',
    'government_affiliated', 'private', 'mixed', 'unknown'
));

INSERT INTO schema_migrations(version) VALUES ('017_postsecondary_levels') ON CONFLICT DO NOTHING;
