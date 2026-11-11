-- Secondary-school cut-off points from sgschooling.com were stored on primary
-- schools that share the short source name ("Admiralty", "Juying", ...),
-- because source aliases were matched without checking the school level.
-- Every affected row already exists on the correct secondary school, and no
-- admission stage applies to a primary school, so the rows are removed. The
-- collector now matches aliases by level (src/schooldb/db.py).
DELETE FROM admission_cutoffs c
USING institutions i
WHERE i.id = c.institution_id AND i.level = 'primary';

INSERT INTO schema_migrations(version) VALUES('057_drop_cutoffs_on_primary_schools') ON CONFLICT DO NOTHING;
