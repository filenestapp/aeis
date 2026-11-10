CREATE TABLE IF NOT EXISTS learning_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_id uuid,
    bottleneck_id uuid,
    intervention_id uuid,
    task_id uuid,
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    session_type text NOT NULL CHECK (session_type IN ('diagnostic', 'practice', 'reassessment', 'stage_check', 'exploration')),
    subject text NOT NULL,
    purpose text NOT NULL,
    status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'submitted', 'graded', 'cancelled')),
    planned_minutes integer NOT NULL CHECK (planned_minutes BETWEEN 1 AND 180),
    current_position integer NOT NULL DEFAULT 1 CHECK (current_position > 0),
    started_at timestamptz,
    submitted_at timestamptz,
    completed_at timestamptz,
    created_by_user_id uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(goal_id, family_id) REFERENCES education_goals(id, family_id) ON DELETE SET NULL,
    FOREIGN KEY(bottleneck_id, family_id) REFERENCES bottlenecks(id, family_id) ON DELETE SET NULL,
    FOREIGN KEY(intervention_id, family_id) REFERENCES interventions(id, family_id) ON DELETE SET NULL,
    FOREIGN KEY(task_id, family_id) REFERENCES tasks(id, family_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS learning_sessions_student_status_idx
ON learning_sessions(student_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS learning_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    session_id uuid NOT NULL,
    question_version_id uuid NOT NULL REFERENCES question_versions(id) ON DELETE RESTRICT,
    position integer NOT NULL CHECK (position > 0),
    response_json jsonb,
    status text NOT NULL DEFAULT 'presented' CHECK (status IN ('presented', 'saved', 'submitted', 'graded')),
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    last_saved_at timestamptz,
    submitted_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(session_id, position),
    UNIQUE(id, family_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(session_id, family_id) REFERENCES learning_sessions(id, family_id) ON DELETE CASCADE,
    CHECK (response_json IS NULL OR jsonb_typeof(response_json) = 'object')
);

CREATE INDEX IF NOT EXISTS learning_attempts_session_idx
ON learning_attempts(session_id, position);

CREATE TABLE IF NOT EXISTS grading_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    attempt_id uuid NOT NULL,
    method text NOT NULL CHECK (method IN ('exact', 'numeric', 'rubric', 'llm', 'human')),
    status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'review_required', 'failed')),
    score numeric,
    max_score numeric NOT NULL CHECK (max_score > 0),
    confidence numeric CHECK (confidence >= 0 AND confidence <= 1),
    mastery_eligible boolean NOT NULL DEFAULT false,
    result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    rubric_version text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(attempt_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(attempt_id, family_id) REFERENCES learning_attempts(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(result_json) = 'object')
);

CREATE TABLE IF NOT EXISTS mastery_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    knowledge_node_id uuid REFERENCES knowledge_nodes(id) ON DELETE SET NULL,
    attempt_id uuid NOT NULL REFERENCES learning_attempts(id) ON DELETE CASCADE,
    grading_run_id uuid NOT NULL REFERENCES grading_runs(id) ON DELETE CASCADE,
    evidence_type text NOT NULL CHECK (evidence_type IN ('diagnostic', 'practice_trend', 'reassessment', 'stage_check')),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected')),
    score numeric,
    max_score numeric NOT NULL CHECK (max_score > 0),
    confidence numeric CHECK (confidence >= 0 AND confidence <= 1),
    observed_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(grading_run_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS mastery_evidence_student_node_idx
ON mastery_evidence(student_id, knowledge_node_id, observed_at DESC);

INSERT INTO schema_migrations(version) VALUES ('026_learning_runtime')
ON CONFLICT DO NOTHING;
