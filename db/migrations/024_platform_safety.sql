CREATE TABLE IF NOT EXISTS idempotency_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    scope text NOT NULL,
    idempotency_key text NOT NULL,
    request_hash text NOT NULL,
    response_status integer,
    response_json jsonb,
    locked_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(actor_user_id, scope, idempotency_key),
    CHECK (response_status IS NULL OR response_status BETWEEN 100 AND 599),
    CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idempotency_keys_expiry_idx
ON idempotency_keys(expires_at);

CREATE TABLE IF NOT EXISTS audit_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    family_id uuid REFERENCES families(id) ON DELETE SET NULL,
    action text NOT NULL,
    resource_type text NOT NULL,
    resource_id text,
    request_id text,
    outcome text NOT NULL CHECK (outcome IN ('succeeded', 'denied', 'failed')),
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS audit_events_actor_time_idx
ON audit_events(actor_user_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_family_time_idx
ON audit_events(family_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION prevent_audit_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS audit_events_no_update ON audit_events;
CREATE TRIGGER audit_events_no_update
BEFORE UPDATE OR DELETE ON audit_events
FOR EACH ROW EXECUTE FUNCTION prevent_audit_event_mutation();

CREATE TABLE IF NOT EXISTS data_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    requested_by_user_id uuid NOT NULL REFERENCES users(id),
    job_type text NOT NULL CHECK (job_type IN ('export', 'delete_family', 'delete_student')),
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_code text,
    started_at timestamptz,
    finished_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS data_jobs_family_time_idx
ON data_jobs(family_id, created_at DESC);

INSERT INTO schema_migrations(version) VALUES ('024_platform_safety')
ON CONFLICT DO NOTHING;
