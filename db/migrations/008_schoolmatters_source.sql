INSERT INTO sources(slug, name, base_url) VALUES
    ('schoolmatters', 'School Matters SG', 'https://schoolmatters.sg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

INSERT INTO schema_migrations(version) VALUES ('008_schoolmatters_source') ON CONFLICT DO NOTHING;
