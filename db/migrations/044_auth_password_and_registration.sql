ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_hash text;

ALTER TABLE auth_challenges
    DROP CONSTRAINT IF EXISTS auth_challenges_purpose_check;

ALTER TABLE auth_challenges
    ADD CONSTRAINT auth_challenges_purpose_check
    CHECK (purpose IN ('sign_in', 'register_email', 'email_change', 'recent_auth'));

INSERT INTO schema_migrations(version) VALUES ('044_auth_password_and_registration')
ON CONFLICT DO NOTHING;
