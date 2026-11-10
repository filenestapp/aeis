INSERT INTO sources(slug, name, base_url) VALUES
    ('private-official', 'Private education institution official websites', 'https://data.gov.sg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

INSERT INTO schema_migrations(version) VALUES ('041_private_official_source')
ON CONFLICT DO NOTHING;
