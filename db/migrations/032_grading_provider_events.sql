-- Operational audit for optional rubric-provider assistance. This table never
-- stores student answers or provider payloads; it records only rollout outcome
-- and bounded timing/error metadata for safe canary decisions.
CREATE TABLE IF NOT EXISTS grading_provider_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    grading_run_id uuid NOT NULL UNIQUE REFERENCES grading_runs(id) ON DELETE CASCADE,
    provider_name text NOT NULL DEFAULT 'openai_compatible',
    provider_status text NOT NULL CHECK (provider_status IN ('disabled', 'used', 'fallback')),
    model_name text,
    subject text NOT NULL,
    session_type text NOT NULL,
    rubric_version text,
    latency_ms bigint NOT NULL CHECK (latency_ms >= 0),
    error_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS grading_provider_events_status_idx
ON grading_provider_events(provider_status, created_at DESC);

CREATE INDEX IF NOT EXISTS grading_provider_events_subject_idx
ON grading_provider_events(subject, session_type, created_at DESC);

INSERT INTO schema_migrations(version) VALUES ('032_grading_provider_events')
ON CONFLICT DO NOTHING;
