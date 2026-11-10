CREATE TABLE IF NOT EXISTS curricula (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    stage text NOT NULL CHECK (stage IN ('p6', 'secondary', 'jc', 'poly', 'university')),
    grade text NOT NULL,
    subject text NOT NULL,
    subject_level text,
    syllabus_version text NOT NULL,
    exam_year integer CHECK (exam_year BETWEEN 2000 AND 2100),
    title text NOT NULL,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retired')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(stage, grade, subject, syllabus_version, exam_year)
);

CREATE TABLE IF NOT EXISTS knowledge_nodes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
    parent_id uuid REFERENCES knowledge_nodes(id) ON DELETE SET NULL,
    node_key text NOT NULL,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    node_type text NOT NULL DEFAULT 'skill' CHECK (node_type IN ('strand', 'topic', 'skill', 'misconception')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(curriculum_id, node_key)
);

CREATE INDEX IF NOT EXISTS knowledge_nodes_curriculum_idx
ON knowledge_nodes(curriculum_id, node_type, node_key);

CREATE TABLE IF NOT EXISTS questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    canonical_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(curriculum_id, canonical_key)
);

CREATE TABLE IF NOT EXISTS question_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    version integer NOT NULL CHECK (version > 0),
    item_type text NOT NULL CHECK (item_type IN ('mcq', 'numeric', 'short_answer', 'structured')),
    stem text NOT NULL,
    options_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    answer_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    max_score numeric NOT NULL CHECK (max_score > 0),
    estimated_minutes integer NOT NULL CHECK (estimated_minutes BETWEEN 1 AND 60),
    difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('foundation', 'easy', 'medium', 'hard', 'challenge')),
    scoring_method text NOT NULL CHECK (scoring_method IN ('exact', 'numeric', 'rubric', 'human_review')),
    rubric_version text,
    publish_state text NOT NULL DEFAULT 'draft' CHECK (publish_state IN ('draft', 'academic_review', 'rights_review', 'grading_validation', 'published', 'retired')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(question_id, version),
    CHECK (jsonb_typeof(options_json) = 'array'),
    CHECK (jsonb_typeof(answer_json) = 'object')
);

CREATE INDEX IF NOT EXISTS question_versions_publish_idx
ON question_versions(publish_state, item_type, created_at DESC);

CREATE TABLE IF NOT EXISTS question_version_nodes (
    question_version_id uuid NOT NULL REFERENCES question_versions(id) ON DELETE CASCADE,
    knowledge_node_id uuid NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
    PRIMARY KEY(question_version_id, knowledge_node_id)
);

CREATE TABLE IF NOT EXISTS content_rights (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_version_id uuid NOT NULL UNIQUE REFERENCES question_versions(id) ON DELETE CASCADE,
    rights_holder text NOT NULL,
    licence text NOT NULL,
    use_scope text NOT NULL CHECK (use_scope IN ('platform_owned', 'licensed_display', 'family_private')),
    territory text NOT NULL DEFAULT 'SG',
    expires_at timestamptz,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expiring', 'expired', 'blocked')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at IS NULL OR expires_at > created_at OR status IN ('expired', 'blocked'))
);

CREATE INDEX IF NOT EXISTS content_rights_status_idx
ON content_rights(status, expires_at);

INSERT INTO curricula(stage, grade, subject, subject_level, syllabus_version, exam_year, title, status)
VALUES ('p6', 'primary_6', 'mathematics', 'standard', 'psle-math-2026', 2026, 'PSLE Mathematics Alpha', 'published')
ON CONFLICT (stage, grade, subject, syllabus_version, exam_year) DO UPDATE SET
    title = EXCLUDED.title, status = EXCLUDED.status, updated_at = now();

INSERT INTO knowledge_nodes(curriculum_id, node_key, title, description, node_type)
SELECT c.id, seed.node_key, seed.title, seed.description, seed.node_type
FROM curricula c
CROSS JOIN (VALUES
    ('ratio-word-problem', 'Ratio word problems', 'Identify quantities, units and the ratio relationship before calculating.', 'skill'),
    ('fraction-of-quantity', 'Fraction of a quantity', 'Translate fraction language into a clear operation and check the unit.', 'skill'),
    ('multi-step-reasoning', 'Multi-step reasoning', 'Plan a sequence of operations and verify whether the final answer fits the context.', 'skill')
) AS seed(node_key, title, description, node_type)
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (curriculum_id, node_key) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description;

INSERT INTO questions(curriculum_id, canonical_key)
SELECT c.id, seed.canonical_key
FROM curricula c
CROSS JOIN (VALUES ('ratio-001'), ('fraction-001'), ('reasoning-001')) AS seed(canonical_key)
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (curriculum_id, canonical_key) DO NOTHING;

INSERT INTO question_versions(question_id, version, item_type, stem, options_json, answer_json, max_score, estimated_minutes, difficulty, scoring_method, publish_state)
SELECT q.id, 1, seed.item_type, seed.stem, seed.options_json::jsonb, seed.answer_json::jsonb, 1, 4, seed.difficulty, seed.scoring_method, 'published'
FROM questions q
JOIN curricula c ON c.id = q.curriculum_id
JOIN (VALUES
    ('ratio-001', 'mcq', 'A box has red and blue counters in the ratio 2:3. If there are 15 blue counters, how many red counters are there?', '[{"id":"A","label":"6"},{"id":"B","label":"10"},{"id":"C","label":"12"},{"id":"D","label":"18"}]', '{"value":"A"}', 'easy', 'exact'),
    ('fraction-001', 'numeric', 'A class has 36 pupils. Two thirds of them bring a water bottle. How many pupils bring a water bottle?', '[]', '{"value":24,"tolerance":0}', 'easy', 'numeric'),
    ('reasoning-001', 'numeric', 'A shop gives a discount of $8 on a $32 bag. What fraction of the original price is the discount?', '[]', '{"value":0.25,"tolerance":0.001}', 'medium', 'numeric')
) AS seed(canonical_key, item_type, stem, options_json, answer_json, difficulty, scoring_method) ON seed.canonical_key = q.canonical_key
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (question_id, version) DO NOTHING;

INSERT INTO question_version_nodes(question_version_id, knowledge_node_id)
SELECT qv.id, kn.id
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id
JOIN curricula c ON c.id = q.curriculum_id
JOIN knowledge_nodes kn ON kn.curriculum_id = c.id AND kn.node_key = CASE q.canonical_key
    WHEN 'ratio-001' THEN 'ratio-word-problem'
    WHEN 'fraction-001' THEN 'fraction-of-quantity'
    ELSE 'multi-step-reasoning'
END
ON CONFLICT DO NOTHING;

INSERT INTO content_rights(question_version_id, rights_holder, licence, use_scope, territory, status)
SELECT qv.id, 'Singapore Education Navigator', 'Platform-owned Alpha diagnostic item', 'platform_owned', 'SG', 'active'
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id
JOIN curricula c ON c.id = q.curriculum_id
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (question_version_id) DO UPDATE SET status = 'active';

INSERT INTO schema_migrations(version) VALUES ('025_learning_content')
ON CONFLICT DO NOTHING;
