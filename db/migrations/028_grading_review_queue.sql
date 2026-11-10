CREATE TABLE IF NOT EXISTS grading_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    attempt_id uuid NOT NULL,
    grading_run_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'in_review', 'approved', 'rejected')),
    reason text NOT NULL,
    proposed_score numeric,
    final_score numeric,
    final_max_score numeric NOT NULL CHECK (final_max_score > 0),
    proposed_result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    final_result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    reviewer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewer_note text,
    created_at timestamptz NOT NULL DEFAULT now(),
    claimed_at timestamptz,
    resolved_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(grading_run_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(attempt_id, family_id) REFERENCES learning_attempts(id, family_id) ON DELETE CASCADE,
    FOREIGN KEY(grading_run_id) REFERENCES grading_runs(id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(proposed_result_json) = 'object'),
    CHECK (jsonb_typeof(final_result_json) = 'object'),
    CHECK (final_score IS NULL OR (final_score >= 0 AND final_score <= final_max_score)),
    CHECK ((status IN ('approved', 'rejected') AND resolved_at IS NOT NULL) OR status IN ('queued', 'in_review'))
);

CREATE INDEX IF NOT EXISTS grading_reviews_family_status_idx
ON grading_reviews(family_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS grading_reviews_student_status_idx
ON grading_reviews(student_id, status, created_at DESC);

INSERT INTO questions(curriculum_id, canonical_key)
SELECT c.id, 'reasoning-003'
FROM curricula c
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (curriculum_id, canonical_key) DO NOTHING;

INSERT INTO question_versions(question_id, version, item_type, stem, options_json, answer_json, max_score, estimated_minutes, difficulty, scoring_method, rubric_version, publish_state)
SELECT q.id, 1, 'short_answer', 'Explain how you would check that a multi-step calculation is reasonable. Include one check you would make before submitting your answer.', '[]'::jsonb,
       '{"criteria":["identifies an operation or estimate check","explains why the check tests reasonableness"]}'::jsonb, 2, 6, 'medium', 'rubric', 'math-p6-reasoning-v1', 'published'
FROM questions q
JOIN curricula c ON c.id = q.curriculum_id
WHERE q.canonical_key = 'reasoning-003' AND c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (question_id, version) DO NOTHING;

INSERT INTO question_version_nodes(question_version_id, knowledge_node_id)
SELECT qv.id, kn.id
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id AND q.canonical_key = 'reasoning-003'
JOIN curricula c ON c.id = q.curriculum_id
JOIN knowledge_nodes kn ON kn.curriculum_id = c.id AND kn.node_key = 'multi-step-reasoning'
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT DO NOTHING;

INSERT INTO content_rights(question_version_id, rights_holder, licence, use_scope, territory, status)
SELECT qv.id, 'Singapore Education Navigator', 'Platform-owned Alpha rubric item', 'platform_owned', 'SG', 'active'
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id AND q.canonical_key = 'reasoning-003'
ON CONFLICT (question_version_id) DO UPDATE SET status = 'active';

INSERT INTO schema_migrations(version) VALUES ('028_grading_review_queue')
ON CONFLICT DO NOTHING;
