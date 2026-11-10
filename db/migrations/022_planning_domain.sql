CREATE TABLE IF NOT EXISTS education_goals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_type text NOT NULL
        CHECK (goal_type IN ('secondary_school', 'pathway', 'course', 'skill', 'application')),
    target_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    target_date date,
    owner text NOT NULL DEFAULT 'shared'
        CHECK (owner IN ('student', 'parent', 'shared')),
    state text NOT NULL DEFAULT 'exploring'
        CHECK (state IN ('exploring', 'candidate', 'active', 'at_risk', 'achieved', 'archived')),
    priority text NOT NULL DEFAULT 'primary'
        CHECK (priority IN ('primary', 'alternative', 'exploration')),
    reason text,
    rule_version text NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_by_user_id uuid NOT NULL REFERENCES users(id),
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(target_json) = 'object'),
    CHECK (reason IS NULL OR length(btrim(reason)) <= 2000),
    CHECK ((state = 'archived' AND archived_at IS NOT NULL) OR state <> 'archived')
);

CREATE INDEX IF NOT EXISTS education_goals_student_state_idx
ON education_goals(student_id, state, priority, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS education_goals_primary_active_idx
ON education_goals(student_id)
WHERE state IN ('candidate', 'active', 'at_risk') AND priority = 'primary';

CREATE TABLE IF NOT EXISTS goal_requirements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    goal_id uuid NOT NULL REFERENCES education_goals(id) ON DELETE CASCADE,
    requirement_key text NOT NULL,
    category text NOT NULL
        CHECK (category IN ('eligibility', 'academic', 'interest_fit', 'cca_portfolio', 'logistics', 'process')),
    operator text NOT NULL
        CHECK (operator IN ('equals', 'in', 'gte', 'lte', 'between', 'known', 'stable', 'complete')),
    target_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    effective_year smallint,
    hard_requirement boolean NOT NULL DEFAULT false,
    evidence_policy_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(goal_id, requirement_key),
    CHECK (length(btrim(requirement_key)) BETWEEN 1 AND 120),
    CHECK (jsonb_typeof(target_json) = 'object'),
    CHECK (jsonb_typeof(evidence_policy_json) = 'object'),
    CHECK (effective_year IS NULL OR effective_year BETWEEN 2000 AND 2200)
);

CREATE INDEX IF NOT EXISTS goal_requirements_goal_idx
ON goal_requirements(goal_id, category, requirement_key);

CREATE TABLE IF NOT EXISTS decision_plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_id uuid NOT NULL,
    scenario text NOT NULL CHECK (length(btrim(scenario)) BETWEEN 1 AND 80),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('draft', 'active', 'archived')),
    rule_version text NOT NULL,
    current_version integer NOT NULL DEFAULT 0 CHECK (current_version >= 0),
    created_by_user_id uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(goal_id, family_id) REFERENCES education_goals(id, family_id) ON DELETE CASCADE,
    CHECK (status <> 'active' OR current_version > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS decision_plans_active_goal_scenario_idx
ON decision_plans(goal_id, scenario)
WHERE status IN ('draft', 'active');

CREATE INDEX IF NOT EXISTS decision_plans_student_updated_idx
ON decision_plans(student_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS plan_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id uuid NOT NULL REFERENCES decision_plans(id) ON DELETE CASCADE,
    version integer NOT NULL CHECK (version > 0),
    snapshot_json jsonb NOT NULL,
    diff_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    generated_reason text NOT NULL DEFAULT 'initial',
    data_as_of timestamptz,
    created_by_user_id uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(plan_id, version),
    CHECK (jsonb_typeof(snapshot_json) = 'object'),
    CHECK (jsonb_typeof(diff_json) = 'object'),
    CHECK (length(btrim(generated_reason)) BETWEEN 1 AND 120)
);

CREATE INDEX IF NOT EXISTS plan_versions_plan_time_idx
ON plan_versions(plan_id, version DESC, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_plan_version_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'plan versions are immutable';
END;
$$;

DROP TRIGGER IF EXISTS plan_versions_no_update ON plan_versions;
CREATE TRIGGER plan_versions_no_update
BEFORE UPDATE OR DELETE ON plan_versions
FOR EACH ROW EXECUTE FUNCTION prevent_plan_version_mutation();

CREATE TABLE IF NOT EXISTS plan_recommendations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_version_id uuid NOT NULL REFERENCES plan_versions(id) ON DELETE CASCADE,
    position smallint NOT NULL CHECK (position > 0),
    institution_id bigint REFERENCES institutions(id) ON DELETE SET NULL,
    recommendation_key text NOT NULL,
    band text NOT NULL CHECK (band IN ('reach', 'match', 'safe')),
    programme text,
    cutoff_low numeric,
    cutoff_high numeric,
    academic_year text,
    trend text,
    confidence text,
    explanation_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    evidence_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(plan_version_id, position),
    CHECK (jsonb_typeof(explanation_json) = 'object'),
    CHECK (jsonb_typeof(evidence_json) = 'array')
);

CREATE INDEX IF NOT EXISTS plan_recommendations_version_band_idx
ON plan_recommendations(plan_version_id, band, position);

CREATE TABLE IF NOT EXISTS plan_risks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_version_id uuid NOT NULL REFERENCES plan_versions(id) ON DELETE CASCADE,
    position smallint NOT NULL CHECK (position > 0),
    code text NOT NULL,
    severity text NOT NULL CHECK (severity IN ('info', 'low', 'medium', 'high', 'blocking')),
    institution_id bigint REFERENCES institutions(id) ON DELETE SET NULL,
    description text,
    details_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(plan_version_id, position),
    CHECK (jsonb_typeof(details_json) = 'object')
);

CREATE INDEX IF NOT EXISTS plan_risks_version_severity_idx
ON plan_risks(plan_version_id, severity, position);

CREATE TABLE IF NOT EXISTS decision_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    goal_id uuid,
    plan_id uuid,
    plan_version_id uuid,
    event_type text NOT NULL,
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(goal_id, family_id) REFERENCES education_goals(id, family_id) ON DELETE SET NULL,
    FOREIGN KEY(plan_id, family_id) REFERENCES decision_plans(id, family_id) ON DELETE SET NULL,
    CHECK (jsonb_typeof(metadata_json) = 'object')
);

CREATE INDEX IF NOT EXISTS decision_events_student_time_idx
ON decision_events(student_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS decision_events_goal_time_idx
ON decision_events(goal_id, occurred_at DESC)
WHERE goal_id IS NOT NULL;

INSERT INTO schema_migrations(version) VALUES ('022_planning_domain')
ON CONFLICT DO NOTHING;
