-- Family collaboration hardening: one active invite per address and a selectable family context.
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS current_family_id uuid REFERENCES families(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS users_current_family_idx
ON users(current_family_id)
WHERE current_family_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS family_invitations_pending_unique_idx
ON family_invitations(family_id, email_normalized)
WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS family_memberships_family_status_idx
ON family_memberships(family_id, status, created_at DESC);

INSERT INTO schema_migrations(version) VALUES ('034_family_collaboration')
ON CONFLICT DO NOTHING;
