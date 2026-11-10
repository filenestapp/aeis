CREATE TABLE IF NOT EXISTS notification_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id uuid,
    event_type text NOT NULL CHECK (event_type IN (
        'plan_deadline',
        'learning_review_due',
        'family_invitation',
        'academic_calendar_change',
        'news_digest'
    )),
    channel text NOT NULL CHECK (channel IN ('email', 'push', 'in_app')),
    dedupe_key text NOT NULL CHECK (length(btrim(dedupe_key)) BETWEEN 1 AND 200),
    subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 200),
    body_text text NOT NULL CHECK (length(btrim(body_text)) BETWEEN 1 AND 4000),
    body_html text,
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'sending', 'sent', 'retry_wait', 'failed', 'blocked', 'cancelled')),
    attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
    next_attempt_at timestamptz,
    locked_at timestamptz,
    last_error_code text,
    last_error_at timestamptz,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS notification_deliveries_dedupe_idx
ON notification_deliveries(user_id, channel, dedupe_key);

CREATE INDEX IF NOT EXISTS notification_deliveries_due_idx
ON notification_deliveries(status, next_attempt_at, created_at)
WHERE status IN ('queued', 'retry_wait');

CREATE INDEX IF NOT EXISTS notification_deliveries_user_time_idx
ON notification_deliveries(family_id, user_id, created_at DESC);

INSERT INTO schema_migrations(version) VALUES ('036_notification_deliveries')
ON CONFLICT DO NOTHING;
