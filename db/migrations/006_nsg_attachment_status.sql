ALTER TABLE nsg_attachments
    ADD COLUMN IF NOT EXISTS fetch_status text NOT NULL DEFAULT 'pending'
        CHECK (fetch_status IN ('pending', 'complete', 'missing')),
    ADD COLUMN IF NOT EXISTS fetch_error text;

UPDATE nsg_attachments
SET fetch_status = 'complete'
WHERE document_id IS NOT NULL AND fetch_status = 'pending';

INSERT INTO schema_migrations(version) VALUES ('006_nsg_attachment_status') ON CONFLICT DO NOTHING;
