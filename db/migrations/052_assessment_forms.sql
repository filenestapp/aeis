CREATE TABLE IF NOT EXISTS assessment_papers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_id uuid NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
    paper_key text NOT NULL,
    title text NOT NULL,
    form_kind text NOT NULL CHECK (form_kind IN ('stage_check', 'whole_paper')),
    source_type text NOT NULL DEFAULT 'platform_owned' CHECK (source_type IN ('platform_owned', 'licensed', 'collected_reference')),
    paper_year integer CHECK (paper_year IS NULL OR paper_year BETWEEN 2000 AND 2100),
    total_marks numeric NOT NULL CHECK (total_marks > 0),
    duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 240),
    rights_status text NOT NULL DEFAULT 'pending' CHECK (rights_status IN ('pending', 'approved', 'blocked', 'expired')),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retired')),
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(curriculum_id, paper_key),
    CHECK (jsonb_typeof(metadata_json) = 'object')
);

CREATE INDEX IF NOT EXISTS assessment_papers_curriculum_idx
    ON assessment_papers(curriculum_id, form_kind, status);

CREATE TABLE IF NOT EXISTS paper_sections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_paper_id uuid NOT NULL REFERENCES assessment_papers(id) ON DELETE CASCADE,
    section_key text NOT NULL,
    title text NOT NULL,
    instructions text NOT NULL DEFAULT '',
    position integer NOT NULL CHECK (position > 0),
    max_marks numeric NOT NULL CHECK (max_marks > 0),
    estimated_minutes integer NOT NULL CHECK (estimated_minutes BETWEEN 1 AND 240),
    UNIQUE(assessment_paper_id, section_key),
    UNIQUE(assessment_paper_id, position)
);

CREATE TABLE IF NOT EXISTS assessment_forms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_paper_id uuid NOT NULL REFERENCES assessment_papers(id) ON DELETE CASCADE,
    form_key text NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    mode text NOT NULL CHECK (mode IN ('online', 'print')),
    content_hash text NOT NULL,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retired')),
    total_marks numeric NOT NULL CHECK (total_marks > 0),
    duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 240),
    manifest_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(assessment_paper_id, form_key, version, mode),
    CHECK (jsonb_typeof(manifest_json) = 'object')
);

CREATE INDEX IF NOT EXISTS assessment_forms_delivery_idx
    ON assessment_forms(status, mode, assessment_paper_id);

CREATE TABLE IF NOT EXISTS assessment_form_items (
    assessment_form_id uuid NOT NULL REFERENCES assessment_forms(id) ON DELETE CASCADE,
    paper_section_id uuid NOT NULL REFERENCES paper_sections(id) ON DELETE RESTRICT,
    question_version_id uuid NOT NULL REFERENCES question_versions(id) ON DELETE RESTRICT,
    position integer NOT NULL CHECK (position > 0),
    marks numeric NOT NULL CHECK (marks > 0),
    required boolean NOT NULL DEFAULT true,
    PRIMARY KEY(assessment_form_id, position),
    UNIQUE(assessment_form_id, question_version_id)
);

CREATE INDEX IF NOT EXISTS assessment_form_items_question_idx
    ON assessment_form_items(question_version_id);

CREATE TABLE IF NOT EXISTS print_artifacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_form_id uuid NOT NULL REFERENCES assessment_forms(id) ON DELETE RESTRICT,
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    learning_session_id uuid REFERENCES learning_sessions(id) ON DELETE SET NULL,
    attempt_code text NOT NULL UNIQUE,
    file_path text,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'ready', 'failed', 'expired')),
    result_status text NOT NULL DEFAULT 'not_returned' CHECK (result_status IN ('not_returned', 'pending_review', 'confirmed')),
    result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    CHECK (jsonb_typeof(result_json) = 'object')
);

CREATE INDEX IF NOT EXISTS print_artifacts_student_idx
    ON print_artifacts(student_id, status, created_at DESC);

ALTER TABLE learning_sessions
    ADD COLUMN IF NOT EXISTS assessment_form_id uuid REFERENCES assessment_forms(id) ON DELETE SET NULL;

ALTER TABLE learning_sessions
    DROP CONSTRAINT IF EXISTS learning_sessions_session_type_check;
ALTER TABLE learning_sessions
    ADD CONSTRAINT learning_sessions_session_type_check
    CHECK (session_type IN ('diagnostic', 'practice', 'reassessment', 'stage_check', 'whole_paper', 'exploration'));

INSERT INTO assessment_papers(curriculum_id, paper_key, title, form_kind, source_type, paper_year, total_marks, duration_minutes, rights_status, status, metadata_json)
SELECT c.id, 'p6-math-alpha-stage-check', 'P6 Mathematics Stage Check (Alpha)', 'stage_check', 'platform_owned', 2026, 3, 12, 'approved', 'published', '{"pilot":true,"questionCount":3}'::jsonb
FROM curricula c
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.subject = 'mathematics' AND c.syllabus_version = 'psle-math-2026'
ON CONFLICT (curriculum_id, paper_key) DO UPDATE SET status = EXCLUDED.status, updated_at = now();

INSERT INTO paper_sections(assessment_paper_id, section_key, title, instructions, position, max_marks, estimated_minutes)
SELECT ap.id, 'core', 'Core skills', 'Complete all three questions. Show enough working to explain your method.', 1, 3, 12
FROM assessment_papers ap
WHERE ap.paper_key = 'p6-math-alpha-stage-check'
ON CONFLICT (assessment_paper_id, section_key) DO UPDATE SET title = EXCLUDED.title, instructions = EXCLUDED.instructions, max_marks = EXCLUDED.max_marks, estimated_minutes = EXCLUDED.estimated_minutes;

INSERT INTO assessment_forms(assessment_paper_id, form_key, version, mode, content_hash, status, total_marks, duration_minutes, manifest_json, published_at)
SELECT ap.id, 'online-alpha-v1', 1, 'online', 'alpha-p6-math-stage-check-v1', 'published', ap.total_marks, ap.duration_minutes, '{"delivery":"online","parityKey":"p6-math-alpha-stage-check-v1"}'::jsonb, now()
FROM assessment_papers ap
WHERE ap.paper_key = 'p6-math-alpha-stage-check'
ON CONFLICT (assessment_paper_id, form_key, version, mode) DO UPDATE SET status = EXCLUDED.status, content_hash = EXCLUDED.content_hash, updated_at = now();

INSERT INTO assessment_forms(assessment_paper_id, form_key, version, mode, content_hash, status, total_marks, duration_minutes, manifest_json, published_at)
SELECT ap.id, 'print-alpha-v1', 1, 'print', 'alpha-p6-math-stage-check-v1', 'published', ap.total_marks, ap.duration_minutes, '{"delivery":"print","parityKey":"p6-math-alpha-stage-check-v1"}'::jsonb, now()
FROM assessment_papers ap
WHERE ap.paper_key = 'p6-math-alpha-stage-check'
ON CONFLICT (assessment_paper_id, form_key, version, mode) DO UPDATE SET status = EXCLUDED.status, content_hash = EXCLUDED.content_hash, updated_at = now();

INSERT INTO assessment_form_items(assessment_form_id, paper_section_id, question_version_id, position, marks, required)
SELECT af.id, ps.id, qv.id, ordered.position, qv.max_score, true
FROM assessment_forms af
JOIN assessment_papers ap ON ap.id = af.assessment_paper_id AND ap.paper_key = 'p6-math-alpha-stage-check'
JOIN paper_sections ps ON ps.assessment_paper_id = ap.id AND ps.section_key = 'core'
JOIN questions q ON q.curriculum_id = ap.curriculum_id
JOIN question_versions qv ON qv.question_id = q.id AND qv.publish_state = 'published'
JOIN (VALUES ('ratio-001', 1), ('fraction-001', 2), ('reasoning-001', 3)) AS ordered(canonical_key, position) ON ordered.canonical_key = q.canonical_key
WHERE af.status = 'published'
ON CONFLICT (assessment_form_id, position) DO UPDATE SET question_version_id = EXCLUDED.question_version_id, marks = EXCLUDED.marks;

INSERT INTO schema_migrations(version) VALUES ('052_assessment_forms') ON CONFLICT DO NOTHING;
