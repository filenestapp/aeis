CREATE TABLE IF NOT EXISTS mastery_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    knowledge_node_id uuid NOT NULL REFERENCES knowledge_nodes(id) ON DELETE RESTRICT,
    state text NOT NULL CHECK (state IN ('unseen', 'developing', 'needs_review', 'secure')),
    attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    confirmed_count integer NOT NULL DEFAULT 0 CHECK (confirmed_count >= 0),
    score numeric NOT NULL DEFAULT 0 CHECK (score >= 0),
    max_score numeric NOT NULL DEFAULT 0 CHECK (max_score >= 0),
    ratio numeric CHECK (ratio IS NULL OR (ratio >= 0 AND ratio <= 1)),
    confidence numeric CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
    last_observed_at timestamptz,
    next_review_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(student_id, curriculum_id, knowledge_node_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS mastery_snapshots_student_state_idx
ON mastery_snapshots(student_id, state, next_review_at);

CREATE TABLE IF NOT EXISTS review_schedule (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    knowledge_node_id uuid NOT NULL REFERENCES knowledge_nodes(id) ON DELETE RESTRICT,
    snapshot_id uuid NOT NULL UNIQUE REFERENCES mastery_snapshots(id) ON DELETE CASCADE,
    status text NOT NULL CHECK (status IN ('queued', 'due', 'completed', 'snoozed')),
    priority integer NOT NULL DEFAULT 50 CHECK (priority BETWEEN 0 AND 100),
    reason text NOT NULL,
    due_at timestamptz NOT NULL,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS review_schedule_student_due_idx
ON review_schedule(student_id, status, due_at, priority DESC);

INSERT INTO questions(curriculum_id, canonical_key)
SELECT c.id, seed.canonical_key
FROM curricula c
CROSS JOIN (VALUES ('ratio-002'), ('fraction-002'), ('reasoning-002')) AS seed(canonical_key)
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (curriculum_id, canonical_key) DO NOTHING;

INSERT INTO question_versions(question_id, version, item_type, stem, options_json, answer_json, max_score, estimated_minutes, difficulty, scoring_method, publish_state)
SELECT q.id, 1, seed.item_type, seed.stem, '[]'::jsonb, seed.answer_json::jsonb, 1, 4, 'medium', 'numeric', 'published'
FROM questions q
JOIN curricula c ON c.id = q.curriculum_id
JOIN (VALUES
    ('ratio-002', 'numeric', 'A recipe uses flour and sugar in the ratio 2:3. If the recipe uses 25 cups in total, how many cups are flour?', '{"value":10,"tolerance":0}'),
    ('fraction-002', 'numeric', 'A student completes three quarters of a 48-question practice set. How many questions did the student complete?', '{"value":36,"tolerance":0}'),
    ('reasoning-002', 'numeric', 'A bus travels 18 km in the first hour and 24 km in the second hour. What is the average distance per hour?', '{"value":21,"tolerance":0}')
) AS seed(canonical_key, item_type, stem, answer_json) ON seed.canonical_key = q.canonical_key
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (question_id, version) DO NOTHING;

INSERT INTO question_version_nodes(question_version_id, knowledge_node_id)
SELECT qv.id, kn.id
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id
JOIN curricula c ON c.id = q.curriculum_id
JOIN knowledge_nodes kn ON kn.curriculum_id = c.id AND kn.node_key = CASE q.canonical_key
    WHEN 'ratio-002' THEN 'ratio-word-problem'
    WHEN 'fraction-002' THEN 'fraction-of-quantity'
    ELSE 'multi-step-reasoning'
END
WHERE q.canonical_key IN ('ratio-002', 'fraction-002', 'reasoning-002')
ON CONFLICT DO NOTHING;

INSERT INTO content_rights(question_version_id, rights_holder, licence, use_scope, territory, status)
SELECT qv.id, 'Singapore Education Navigator', 'Platform-owned Alpha practice item', 'platform_owned', 'SG', 'active'
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id
WHERE q.canonical_key IN ('ratio-002', 'fraction-002', 'reasoning-002')
ON CONFLICT (question_version_id) DO UPDATE SET status = 'active';

INSERT INTO schema_migrations(version) VALUES ('027_learning_mastery_adaptation')
ON CONFLICT DO NOTHING;
