INSERT INTO sources(slug, name, base_url) VALUES
    ('institution-reconcile', 'School identity reconciliation', 'https://data.gov.sg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, base_url = EXCLUDED.base_url;

INSERT INTO schema_migrations(version) VALUES ('040_institution_reconcile_source')
ON CONFLICT DO NOTHING;
