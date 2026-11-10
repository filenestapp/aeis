-- Family-scoped school comparisons. The ordered slug array preserves the
-- user's comparison columns while keeping public school records canonical.
CREATE TABLE IF NOT EXISTS saved_comparisons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    student_id uuid,
    title text NOT NULL DEFAULT 'School comparison',
    school_slugs text[] NOT NULL,
    created_by_user_id uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (student_id, family_id) REFERENCES students(id, family_id) ON DELETE CASCADE,
    CHECK (cardinality(school_slugs) BETWEEN 2 AND 3),
    CHECK (length(btrim(title)) BETWEEN 1 AND 200),
    CHECK (array_position(school_slugs, NULL) IS NULL)
);

CREATE INDEX IF NOT EXISTS saved_comparisons_family_time_idx
ON saved_comparisons(family_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS saved_comparisons_student_time_idx
ON saved_comparisons(student_id, updated_at DESC)
WHERE student_id IS NOT NULL;

INSERT INTO schema_migrations(version) VALUES ('033_saved_comparisons')
ON CONFLICT DO NOTHING;
