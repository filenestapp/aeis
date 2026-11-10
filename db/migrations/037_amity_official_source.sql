INSERT INTO sources(slug, name, base_url) VALUES
    ('amity-official', 'Amity Global Institute official website', 'https://www.amitysingapore.sg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

INSERT INTO schema_migrations(version) VALUES ('037_amity_official_source')
ON CONFLICT DO NOTHING;
