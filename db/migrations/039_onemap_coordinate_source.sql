INSERT INTO sources(slug, name, base_url) VALUES
    ('onemap', 'OneMap Singapore', 'https://www.onemap.gov.sg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

INSERT INTO schema_migrations(version) VALUES ('039_onemap_coordinate_source')
ON CONFLICT DO NOTHING;
