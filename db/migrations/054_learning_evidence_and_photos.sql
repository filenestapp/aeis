CREATE TABLE IF NOT EXISTS photo_grading_submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
 student_id uuid NOT NULL,
 subject text NOT NULL,
 stage text NOT NULL,
 image_mime text NOT NULL CHECK(image_mime IN ('image/jpeg','image/png')),
 image_data bytea NOT NULL CHECK(octet_length(image_data)<=6291456),
 result_json jsonb NOT NULL CHECK(jsonb_typeof(result_json)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(student_id,family_id) REFERENCES students(id,family_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS photo_grading_student_idx ON photo_grading_submissions(student_id,created_at DESC);
ALTER TABLE curricula DROP CONSTRAINT IF EXISTS curricula_stage_check;
ALTER TABLE curricula ADD CONSTRAINT curricula_stage_check CHECK(stage IN ('p5','p6','secondary','jc','poly','university'));

-- Retire the erroneous answer key without rewriting historical attempts.
INSERT INTO question_versions(question_id,version,item_type,stem,options_json,answer_json,max_score,estimated_minutes,difficulty,scoring_method,publish_state)
SELECT qv.question_id,2,qv.item_type,qv.stem,qv.options_json,'{"value":"B","explanation":"15 blue counters represent 3 units. One unit is 5, so 2 red units are 10."}'::jsonb,qv.max_score,qv.estimated_minutes,qv.difficulty,qv.scoring_method,'published'
FROM question_versions qv JOIN questions q ON q.id=qv.question_id
WHERE q.canonical_key='ratio-001' AND qv.version=1 AND qv.stem='A box has red and blue counters in the ratio 2:3. If there are 15 blue counters, how many red counters are there?'
ON CONFLICT(question_id,version) DO NOTHING;
INSERT INTO question_version_nodes(question_version_id,knowledge_node_id)
SELECT fixed.id,qvn.knowledge_node_id FROM question_versions old JOIN questions q ON q.id=old.question_id AND q.canonical_key='ratio-001'
JOIN question_versions fixed ON fixed.question_id=q.id AND fixed.version=2 JOIN question_version_nodes qvn ON qvn.question_version_id=old.id WHERE old.version=1 ON CONFLICT DO NOTHING;
INSERT INTO content_rights(question_version_id,rights_holder,licence,use_scope,territory,status)
SELECT fixed.id,cr.rights_holder,cr.licence,cr.use_scope,cr.territory,cr.status FROM question_versions old JOIN questions q ON q.id=old.question_id AND q.canonical_key='ratio-001'
JOIN question_versions fixed ON fixed.question_id=q.id AND fixed.version=2 JOIN content_rights cr ON cr.question_version_id=old.id WHERE old.version=1 ON CONFLICT(question_version_id) DO NOTHING;
UPDATE question_versions qv SET publish_state='retired' FROM questions q WHERE q.id=qv.question_id AND q.canonical_key='ratio-001' AND qv.version=1 AND EXISTS(SELECT 1 FROM question_versions fixed WHERE fixed.question_id=q.id AND fixed.version=2);
UPDATE grading_runs gr SET mastery_eligible=false FROM learning_attempts la,question_versions qv,questions q WHERE gr.attempt_id=la.id AND la.question_version_id=qv.id AND qv.question_id=q.id AND q.canonical_key='ratio-001' AND qv.version=1;
-- Existing published forms remain immutable and are replaced by the next migration.
UPDATE assessment_forms af SET status='retired' WHERE EXISTS(SELECT 1 FROM assessment_form_items afi JOIN question_versions qv ON qv.id=afi.question_version_id WHERE afi.assessment_form_id=af.id AND qv.publish_state='retired');
INSERT INTO schema_migrations(version) VALUES('054_learning_evidence_and_photos') ON CONFLICT DO NOTHING;
