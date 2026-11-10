CREATE TABLE IF NOT EXISTS gaps (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_id uuid NOT NULL,
    requirement_id uuid REFERENCES goal_requirements(id) ON DELETE SET NULL,
    gap_key text NOT NULL,
    status text NOT NULL CHECK (status IN ('met', 'partially_met', 'not_met', 'unknown', 'not_applicable')),
    target_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    current_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    gap_value numeric,
    evidence_count integer NOT NULL DEFAULT 0 CHECK (evidence_count >= 0),
    confidence text NOT NULL DEFAULT 'low' CHECK (confidence IN ('low', 'medium', 'high')),
    deadline date,
    controllability text NOT NULL DEFAULT 'medium' CHECK (controllability IN ('low', 'medium', 'high')),
    impact text NOT NULL DEFAULT 'medium' CHECK (impact IN ('low', 'medium', 'high')),
    urgency text NOT NULL DEFAULT 'medium' CHECK (urgency IN ('low', 'medium', 'high')),
    rule_version text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    UNIQUE(goal_id, gap_key),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(goal_id, family_id) REFERENCES education_goals(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(target_json) = 'object'),
    CHECK (jsonb_typeof(current_json) = 'object')
);

CREATE INDEX IF NOT EXISTS gaps_student_status_idx
ON gaps(student_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS bottlenecks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_id uuid NOT NULL,
    gap_id uuid NOT NULL,
    category text NOT NULL CHECK (category IN (
        'hard_eligibility', 'academic_knowledge', 'academic_execution', 'language_access',
        'cca_portfolio', 'decision_uncertainty', 'administrative', 'resource_logistics', 'behaviour_routine'
    )),
    state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'observing', 'resolved', 'overridden')),
    rank text NOT NULL DEFAULT 'primary' CHECK (rank IN ('primary', 'secondary')),
    impact text NOT NULL DEFAULT 'medium' CHECK (impact IN ('low', 'medium', 'high')),
    urgency text NOT NULL DEFAULT 'medium' CHECK (urgency IN ('low', 'medium', 'high')),
    controllability text NOT NULL DEFAULT 'medium' CHECK (controllability IN ('low', 'medium', 'high')),
    evidence_weight numeric NOT NULL DEFAULT 0.5 CHECK (evidence_weight >= 0 AND evidence_weight <= 1),
    priority_reason text NOT NULL,
    hypothesis text NOT NULL,
    evidence_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    override_reason text,
    resolved_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(goal_id, family_id) REFERENCES education_goals(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(gap_id, family_id) REFERENCES gaps(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(evidence_json) = 'array'),
    CHECK ((state = 'resolved' AND resolved_at IS NOT NULL) OR state <> 'resolved')
);

CREATE UNIQUE INDEX IF NOT EXISTS bottlenecks_active_primary_student_idx
ON bottlenecks(student_id)
WHERE state = 'active' AND rank = 'primary';

CREATE INDEX IF NOT EXISTS bottlenecks_student_state_idx
ON bottlenecks(student_id, state, rank, updated_at DESC);

CREATE TABLE IF NOT EXISTS interventions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_id uuid NOT NULL,
    bottleneck_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'completed', 'blocked', 'archived')),
    title text NOT NULL,
    hypothesis text NOT NULL,
    objective text NOT NULL,
    success_criteria text NOT NULL,
    reassessment text NOT NULL,
    fallback text NOT NULL,
    load_minutes integer NOT NULL CHECK (load_minutes BETWEEN 1 AND 10080),
    owner text NOT NULL DEFAULT 'student' CHECK (owner IN ('student', 'parent', 'shared', 'educator')),
    start_date date,
    due_date date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(goal_id, family_id) REFERENCES education_goals(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(bottleneck_id, family_id) REFERENCES bottlenecks(id, family_id) ON DELETE CASCADE,
    CHECK (due_date IS NULL OR start_date IS NULL OR due_date >= start_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS interventions_active_bottleneck_idx
ON interventions(bottleneck_id)
WHERE status IN ('draft', 'active');

CREATE INDEX IF NOT EXISTS interventions_student_status_idx
ON interventions(student_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_id uuid NOT NULL,
    bottleneck_id uuid NOT NULL,
    intervention_id uuid NOT NULL,
    position smallint NOT NULL CHECK (position > 0),
    task_type text NOT NULL CHECK (task_type IN ('diagnostic', 'practice', 'review', 'administrative', 'reflection', 'reassessment')),
    title text NOT NULL,
    description text NOT NULL,
    status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'completed', 'skipped')),
    estimated_minutes integer NOT NULL CHECK (estimated_minutes BETWEEN 1 AND 180),
    due_date date,
    owner text NOT NULL DEFAULT 'student' CHECK (owner IN ('student', 'parent', 'shared', 'educator')),
    success_criteria text NOT NULL,
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    UNIQUE(intervention_id, position),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(goal_id, family_id) REFERENCES education_goals(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(bottleneck_id, family_id) REFERENCES bottlenecks(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(intervention_id, family_id) REFERENCES interventions(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(metadata_json) = 'object'),
    CHECK ((status = 'completed' AND completed_at IS NOT NULL) OR status <> 'completed')
);

CREATE INDEX IF NOT EXISTS tasks_student_status_due_idx
ON tasks(student_id, status, due_date, position);

CREATE TABLE IF NOT EXISTS task_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    task_id uuid NOT NULL,
    evidence_type text NOT NULL CHECK (evidence_type IN ('diagnostic', 'practice_trend', 'official_result', 'portfolio', 'user_declaration', 'administrative')),
    status text NOT NULL DEFAULT 'unconfirmed' CHECK (status IN ('unconfirmed', 'confirmed', 'rejected')),
    evidence_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    confirmed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(task_id, family_id) REFERENCES tasks(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(evidence_json) = 'object')
);

CREATE INDEX IF NOT EXISTS task_evidence_task_time_idx
ON task_evidence(task_id, created_at DESC);

INSERT INTO schema_migrations(version) VALUES ('023_growth_tasks')
ON CONFLICT DO NOTHING;
