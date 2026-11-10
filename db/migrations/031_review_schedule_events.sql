-- Append-only review lifecycle events. The current review_schedule row is a
-- projection for the next review; this table preserves what actually happened
-- for every targeted practice or reassessment session.
CREATE TABLE IF NOT EXISTS review_schedule_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    review_schedule_id uuid NOT NULL REFERENCES review_schedule(id) ON DELETE CASCADE,
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    knowledge_node_id uuid NOT NULL REFERENCES knowledge_nodes(id) ON DELETE RESTRICT,
    learning_session_id uuid NOT NULL REFERENCES learning_sessions(id) ON DELETE CASCADE,
    event_type text NOT NULL CHECK (event_type IN ('started', 'completed', 'snoozed')),
    due_at timestamptz NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(metadata_json) = 'object'),
    UNIQUE(learning_session_id, event_type)
);

CREATE INDEX IF NOT EXISTS review_schedule_events_student_occurred_idx
ON review_schedule_events(student_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS review_schedule_events_node_occurred_idx
ON review_schedule_events(student_id, knowledge_node_id, occurred_at DESC);

INSERT INTO schema_migrations(version) VALUES ('031_review_schedule_events')
ON CONFLICT DO NOTHING;
