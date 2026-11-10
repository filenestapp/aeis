CREATE TABLE IF NOT EXISTS wrong_answers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    question_version_id uuid NOT NULL REFERENCES question_versions(id) ON DELETE RESTRICT,
    knowledge_node_id uuid REFERENCES knowledge_nodes(id) ON DELETE SET NULL,
    state text NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'explained', 'practising', 'retest_due', 'verified', 'resolved')),
    error_type text NOT NULL DEFAULT 'to_confirm' CHECK (error_type IN ('concept', 'method', 'calculation', 'comprehension', 'expression', 'careless', 'blank', 'to_confirm')),
    response_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    correct_answer_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    score numeric NOT NULL DEFAULT 0,
    max_score numeric NOT NULL DEFAULT 1 CHECK (max_score > 0),
    explanation text NOT NULL DEFAULT '',
    source_type text NOT NULL DEFAULT 'real_question' CHECK (source_type IN ('real_question', 'ai_variant', 'internal')),
    first_error_at timestamptz NOT NULL DEFAULT now(),
    last_error_at timestamptz NOT NULL DEFAULT now(),
    next_retest_at timestamptz,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(student_id, question_version_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(response_json) = 'object'),
    CHECK (jsonb_typeof(correct_answer_json) = 'object')
);

CREATE TABLE IF NOT EXISTS wrong_answer_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    wrong_answer_id uuid NOT NULL REFERENCES wrong_answers(id) ON DELETE CASCADE,
    attempt_id uuid NOT NULL,
    score numeric NOT NULL DEFAULT 0,
    max_score numeric NOT NULL DEFAULT 1 CHECK (max_score > 0),
    response_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    event_type text NOT NULL DEFAULT 'incorrect' CHECK (event_type IN ('incorrect', 'explained', 'retest_started', 'retest_passed', 'retest_failed', 'resolved')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(attempt_id, family_id) REFERENCES learning_attempts(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(response_json) = 'object')
);

CREATE INDEX IF NOT EXISTS wrong_answers_student_state_idx ON wrong_answers(student_id, state, next_retest_at NULLS LAST, updated_at DESC);
CREATE INDEX IF NOT EXISTS wrong_answer_events_answer_idx ON wrong_answer_events(wrong_answer_id, created_at DESC);

ALTER TABLE wrong_answer_events ALTER COLUMN score SET DEFAULT 0;
ALTER TABLE wrong_answer_events ALTER COLUMN max_score SET DEFAULT 1;

INSERT INTO schema_migrations(version) VALUES ('051_wrong_answers') ON CONFLICT DO NOTHING;
