-- Schools a signed-in parent follows. Following a primary school opts the
-- user into P1 registration reminders (family/admission_reminders.go), sent
-- by email before each registration phase opens.
CREATE TABLE IF NOT EXISTS school_follows (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, institution_id)
);

CREATE INDEX IF NOT EXISTS school_follows_institution_idx ON school_follows(institution_id);

INSERT INTO schema_migrations(version) VALUES ('059_school_follows') ON CONFLICT DO NOTHING;
