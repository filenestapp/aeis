CREATE TABLE IF NOT EXISTS students (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    display_name text NOT NULL,
    current_stage text
        CHECK (current_stage IS NULL OR current_stage IN ('p5', 'p6', 'secondary_1_2', 'other')),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived', 'deleting', 'deleted')),
    onboarding_status text NOT NULL DEFAULT 'in_progress'
        CHECK (onboarding_status IN ('in_progress', 'completed')),
    onboarding_step smallint NOT NULL DEFAULT 1
        CHECK (onboarding_step BETWEEN 1 AND 5),
    profile_version integer NOT NULL DEFAULT 1
        CHECK (profile_version > 0),
    created_by_user_id uuid NOT NULL REFERENCES users(id),
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(id, family_id),
    CHECK (length(btrim(display_name)) BETWEEN 1 AND 80),
    CHECK ((onboarding_status = 'completed' AND completed_at IS NOT NULL) OR onboarding_status = 'in_progress')
);

CREATE INDEX IF NOT EXISTS students_family_status_idx
ON students(family_id, status, created_at);

CREATE TABLE IF NOT EXISTS student_profile_fields (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    field_key text NOT NULL,
    field_version integer NOT NULL CHECK (field_version > 0),
    value_json jsonb,
    value_status text NOT NULL
        CHECK (value_status IN ('known', 'unknown', 'not_applicable')),
    source_type text NOT NULL
        CHECK (source_type IN ('user_provided', 'system_derived', 'imported', 'diagnostic')),
    source_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    visibility text NOT NULL DEFAULT 'family'
        CHECK (visibility IN ('family', 'guardians', 'student', 'owner_only')),
    confidence_status text NOT NULL DEFAULT 'self_reported'
        CHECK (confidence_status IN ('confirmed', 'self_reported', 'inferred', 'unverified')),
    confirmed_at timestamptz,
    supersedes_field_id bigint REFERENCES student_profile_fields(id),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(student_id, field_key, field_version),
    CHECK (length(field_key) BETWEEN 1 AND 64),
    CHECK ((value_status = 'known' AND value_json IS NOT NULL) OR (value_status <> 'known' AND value_json IS NULL))
);

CREATE INDEX IF NOT EXISTS student_profile_fields_latest_idx
ON student_profile_fields(student_id, field_key, field_version DESC);

CREATE TABLE IF NOT EXISTS student_school_enrolments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    institution_id bigint REFERENCES institutions(id) ON DELETE SET NULL,
    school_name_text text,
    stage text,
    start_year smallint,
    end_year smallint,
    is_current boolean NOT NULL DEFAULT false,
    source_type text NOT NULL DEFAULT 'user_provided'
        CHECK (source_type IN ('user_provided', 'system_derived', 'imported')),
    source_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    visibility text NOT NULL DEFAULT 'family'
        CHECK (visibility IN ('family', 'guardians', 'student', 'owner_only')),
    confirmed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (institution_id IS NOT NULL OR NULLIF(btrim(school_name_text), '') IS NOT NULL),
    CHECK (start_year IS NULL OR start_year BETWEEN 1980 AND 2200),
    CHECK (end_year IS NULL OR end_year BETWEEN 1980 AND 2200),
    CHECK (start_year IS NULL OR end_year IS NULL OR end_year >= start_year)
);

CREATE UNIQUE INDEX IF NOT EXISTS student_school_enrolments_current_idx
ON student_school_enrolments(student_id)
WHERE is_current;

CREATE TABLE IF NOT EXISTS consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid,
    purpose text NOT NULL,
    policy_version text NOT NULL,
    status text NOT NULL CHECK (status IN ('granted', 'withdrawn')),
    decided_by_user_id uuid NOT NULL REFERENCES users(id),
    granted_at timestamptz,
    withdrawn_at timestamptz,
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (length(purpose) BETWEEN 1 AND 80),
    CHECK (length(policy_version) BETWEEN 1 AND 40),
    CHECK ((status = 'granted' AND granted_at IS NOT NULL AND withdrawn_at IS NULL)
        OR (status = 'withdrawn' AND withdrawn_at IS NOT NULL)),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS consents_family_purpose_idx
ON consents(family_id, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS consents_student_purpose_idx
ON consents(student_id, purpose, created_at DESC)
WHERE student_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS notification_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id uuid,
    event_type text NOT NULL,
    channel text NOT NULL CHECK (channel IN ('email', 'push', 'in_app')),
    enabled boolean NOT NULL DEFAULT false,
    lead_time_minutes integer CHECK (lead_time_minutes IS NULL OR lead_time_minutes BETWEEN 0 AND 525600),
    quiet_hours_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS notification_preferences_family_unique_idx
ON notification_preferences(family_id, user_id, event_type, channel)
WHERE student_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS notification_preferences_student_unique_idx
ON notification_preferences(family_id, user_id, student_id, event_type, channel)
WHERE student_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_family_preferences (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    current_student_id uuid,
    onboarding_resume_student_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(user_id, family_id),
    FOREIGN KEY(family_id, user_id) REFERENCES family_memberships(family_id, user_id) ON DELETE CASCADE,
    FOREIGN KEY(current_student_id, family_id) REFERENCES students(id, family_id),
    FOREIGN KEY(onboarding_resume_student_id, family_id) REFERENCES students(id, family_id)
);

INSERT INTO schema_migrations(version) VALUES ('021_student_profile_privacy')
ON CONFLICT DO NOTHING;
