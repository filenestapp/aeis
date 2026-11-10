CREATE TABLE IF NOT EXISTS grading_appeals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid NOT NULL,
    grading_review_id uuid NOT NULL REFERENCES grading_reviews(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'in_review', 'accepted', 'rejected')),
    reason text NOT NULL,
    requested_score numeric,
    final_score numeric,
    reviewer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewer_note text,
    created_at timestamptz NOT NULL DEFAULT now(),
    claimed_at timestamptz,
    resolved_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(grading_review_id),
    FOREIGN KEY(student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    CHECK (char_length(trim(reason)) BETWEEN 1 AND 2000),
    CHECK (requested_score IS NULL OR requested_score >= 0),
    CHECK (final_score IS NULL OR final_score >= 0),
    CHECK ((status IN ('accepted', 'rejected') AND resolved_at IS NOT NULL) OR status IN ('submitted', 'in_review'))
);

CREATE INDEX IF NOT EXISTS grading_appeals_family_status_idx
ON grading_appeals(family_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS grading_appeals_student_idx
ON grading_appeals(student_id, created_at DESC);

INSERT INTO schema_migrations(version) VALUES ('029_grading_appeals')
ON CONFLICT DO NOTHING;
