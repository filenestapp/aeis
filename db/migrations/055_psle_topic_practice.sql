-- Original topic practice, not a full official PSLE exam or an AL predictor.
ALTER TABLE knowledge_nodes ADD COLUMN IF NOT EXISTS source_url text NOT NULL DEFAULT '';
INSERT INTO curricula(stage,grade,subject,subject_level,syllabus_version,exam_year,title,status)
VALUES('p5','primary_5','mathematics','standard','primary-math-2026',2026,'P5 Mathematics Topic Practice','published')
ON CONFLICT(stage,grade,subject,syllabus_version,exam_year) DO NOTHING;
INSERT INTO knowledge_nodes(curriculum_id,node_key,title,description,node_type,source_url) SELECT c.id,s.node_key,s.title,s.description,'skill','https://www.moe.gov.sg/-/media/files/primary/2021-primary-mathematics-syllabus-p1-to-p6-updated-october-2025.pdf' FROM curricula c JOIN (VALUES
('p5','fraction-of-quantity','Fraction of a quantity','Multiply a whole quantity by a fraction; check the resulting unit.'),
('p5','percentage-of-quantity','Percentage of a quantity','Find a percentage part of a whole.'),
('p5','triangle-area','Area of a triangle','Use the perpendicular height and the corresponding base.'),
('p5','cuboid-volume','Volume of a cuboid','Multiply length, width and height; use cubic units.'),
('p6','percentage-of-quantity','Percentage of a quantity','Review percentage of a whole before percentage change.'),
('p6','circle-area','Area of a circle','Use the radius and the supplied value of pi.'),
('p6','cuboid-volume','Volume of a cuboid','Review cubic units and cuboid volume.')) s(stage,node_key,title,description) ON s.stage=c.stage WHERE c.subject='mathematics' AND c.exam_year=2026 ON CONFLICT(curriculum_id,node_key) DO NOTHING;
CREATE TEMP TABLE learning_seed(stage text,canonical_key text,node_key text,stem text,answer numeric,explanation text);
INSERT INTO learning_seed VALUES
('p5','fraction-transfer-1','fraction-of-quantity','A club has 36 members. Two thirds bring a notebook. How many members bring a notebook?','24','Divide 36 by 3, then multiply by 2: 24.'),
('p5','percentage-transfer-1','percentage-of-quantity','A book costs $60. The shop gives a 25% discount. What is the discount in dollars?','15','25% is one quarter. Divide 60 by 4 to get 15 dollars.'),
('p5','volume-transfer-1','cuboid-volume','A cuboid has length 6 cm, width 4 cm and height 3 cm. What is its volume in cubic centimetres?','72','Volume = length x width x height = 6 x 4 x 3 = 72 cubic centimetres.'),
('p5','triangle-transfer-1','triangle-area','A triangle has base 10 cm and perpendicular height 6 cm. What is its area in square centimetres?','30','Area = base x perpendicular height / 2 = 10 x 6 / 2 = 30 square centimetres.'),
('p5','fraction-transfer-2','fraction-of-quantity','A club has 48 members. Two thirds bring a notebook. How many members bring a notebook?','32','Divide 48 by 3, then multiply by 2: 32.'),
('p5','percentage-transfer-2','percentage-of-quantity','A book costs $80. The shop gives a 25% discount. What is the discount in dollars?','20','25% is one quarter. Divide 80 by 4 to get 20 dollars.'),
('p5','volume-transfer-2','cuboid-volume','A cuboid has length 7 cm, width 4 cm and height 3 cm. What is its volume in cubic centimetres?','84','Volume = length x width x height = 7 x 4 x 3 = 84 cubic centimetres.'),
('p5','triangle-transfer-2','triangle-area','A triangle has base 12 cm and perpendicular height 6 cm. What is its area in square centimetres?','36','Area = base x perpendicular height / 2 = 12 x 6 / 2 = 36 square centimetres.'),
('p5','fraction-transfer-3','fraction-of-quantity','A club has 60 members. Two thirds bring a notebook. How many members bring a notebook?','40','Divide 60 by 3, then multiply by 2: 40.'),
('p5','percentage-transfer-3','percentage-of-quantity','A book costs $100. The shop gives a 25% discount. What is the discount in dollars?','25','25% is one quarter. Divide 100 by 4 to get 25 dollars.'),
('p5','volume-transfer-3','cuboid-volume','A cuboid has length 8 cm, width 4 cm and height 3 cm. What is its volume in cubic centimetres?','96','Volume = length x width x height = 8 x 4 x 3 = 96 cubic centimetres.'),
('p5','triangle-transfer-3','triangle-area','A triangle has base 14 cm and perpendicular height 6 cm. What is its area in square centimetres?','42','Area = base x perpendicular height / 2 = 14 x 6 / 2 = 42 square centimetres.'),
('p6','fraction-transfer-1','fraction-of-quantity','A club has 36 members. Two thirds bring a notebook. How many members bring a notebook?','24','Divide 36 by 3, then multiply by 2: 24.'),
('p6','percentage-transfer-1','percentage-of-quantity','A book costs $60. The shop gives a 25% discount. What is the discount in dollars?','15','25% is one quarter. Divide 60 by 4 to get 15 dollars.'),
('p6','volume-transfer-1','cuboid-volume','A cuboid has length 6 cm, width 4 cm and height 3 cm. What is its volume in cubic centimetres?','72','Volume = length x width x height = 6 x 4 x 3 = 72 cubic centimetres.'),
('p6','ratio-transfer-1','ratio-word-problem','The ratio of red to blue beads is 2:3. There are 18 blue beads. How many red beads are there?','12','One unit is 18 / 3. Two units are 12.'),
('p6','circle-transfer-1','circle-area','A circle has radius 7 cm. Use pi = 22/7. What is its area in square centimetres?','154','Area = pi x radius x radius = 22/7 x 7 x 7 = 154.'),
('p6','fraction-transfer-2','fraction-of-quantity','A club has 48 members. Two thirds bring a notebook. How many members bring a notebook?','32','Divide 48 by 3, then multiply by 2: 32.'),
('p6','percentage-transfer-2','percentage-of-quantity','A book costs $80. The shop gives a 25% discount. What is the discount in dollars?','20','25% is one quarter. Divide 80 by 4 to get 20 dollars.'),
('p6','volume-transfer-2','cuboid-volume','A cuboid has length 7 cm, width 4 cm and height 3 cm. What is its volume in cubic centimetres?','84','Volume = length x width x height = 7 x 4 x 3 = 84 cubic centimetres.'),
('p6','ratio-transfer-2','ratio-word-problem','The ratio of red to blue beads is 2:3. There are 21 blue beads. How many red beads are there?','14','One unit is 21 / 3. Two units are 14.'),
('p6','circle-transfer-2','circle-area','A circle has radius 14 cm. Use pi = 22/7. What is its area in square centimetres?','616','Area = pi x radius x radius = 22/7 x 14 x 14 = 616.'),
('p6','fraction-transfer-3','fraction-of-quantity','A club has 60 members. Two thirds bring a notebook. How many members bring a notebook?','40','Divide 60 by 3, then multiply by 2: 40.'),
('p6','percentage-transfer-3','percentage-of-quantity','A book costs $100. The shop gives a 25% discount. What is the discount in dollars?','25','25% is one quarter. Divide 100 by 4 to get 25 dollars.'),
('p6','volume-transfer-3','cuboid-volume','A cuboid has length 8 cm, width 4 cm and height 3 cm. What is its volume in cubic centimetres?','96','Volume = length x width x height = 8 x 4 x 3 = 96 cubic centimetres.'),
('p6','ratio-transfer-3','ratio-word-problem','The ratio of red to blue beads is 2:3. There are 24 blue beads. How many red beads are there?','16','One unit is 24 / 3. Two units are 16.'),
('p6','circle-transfer-3','circle-area','A circle has radius 21 cm. Use pi = 22/7. What is its area in square centimetres?','1386','Area = pi x radius x radius = 22/7 x 21 x 21 = 1386.');
INSERT INTO questions(curriculum_id,canonical_key) SELECT c.id,s.canonical_key FROM learning_seed s JOIN curricula c ON c.stage=s.stage AND c.subject='mathematics' AND c.exam_year=2026 ON CONFLICT DO NOTHING;
INSERT INTO question_versions(question_id,version,item_type,stem,answer_json,max_score,estimated_minutes,difficulty,scoring_method,publish_state)
SELECT q.id,1,'numeric',s.stem,jsonb_build_object('value',s.answer,'tolerance',0,'explanation',s.explanation),1,3,'medium','numeric','published'
FROM learning_seed s JOIN curricula c ON c.stage=s.stage AND c.subject='mathematics' AND c.exam_year=2026 JOIN questions q ON q.curriculum_id=c.id AND q.canonical_key=s.canonical_key ON CONFLICT DO NOTHING;
INSERT INTO question_version_nodes(question_version_id,knowledge_node_id)
SELECT qv.id,kn.id FROM learning_seed s JOIN curricula c ON c.stage=s.stage AND c.subject='mathematics' AND c.exam_year=2026 JOIN questions q ON q.curriculum_id=c.id AND q.canonical_key=s.canonical_key JOIN question_versions qv ON qv.question_id=q.id JOIN knowledge_nodes kn ON kn.curriculum_id=c.id AND kn.node_key=s.node_key ON CONFLICT DO NOTHING;
INSERT INTO content_rights(question_version_id,rights_holder,licence,use_scope,status)
SELECT qv.id,'Singapore Education Navigator','Original topic-practice item','platform_owned','active' FROM learning_seed s JOIN curricula c ON c.stage=s.stage AND c.subject='mathematics' AND c.exam_year=2026 JOIN questions q ON q.curriculum_id=c.id AND q.canonical_key=s.canonical_key JOIN question_versions qv ON qv.question_id=q.id ON CONFLICT DO NOTHING;
DROP TABLE learning_seed;

INSERT INTO assessment_papers(curriculum_id,paper_key,title,form_kind,total_marks,duration_minutes,rights_status,status,metadata_json)
SELECT c.id,c.stage||'-math-topic-'||s.kind,upper(c.stage)||' Mathematics '||s.title,s.kind,s.count,s.count*3,'approved','published','{"coverage":"selected_topics","officialExam":false}'::jsonb
FROM curricula c CROSS JOIN (VALUES('stage_check','Stage Check',3),('whole_paper','Topic Mock Test',12)) s(kind,title,count)
WHERE c.stage IN ('p5','p6') AND c.subject='mathematics' AND c.exam_year=2026 ON CONFLICT DO NOTHING;
INSERT INTO paper_sections(assessment_paper_id,section_key,title,instructions,position,max_marks,estimated_minutes)
SELECT id,'core','Selected curriculum topics','Answer independently. This topic test does not predict a PSLE AL.',1,total_marks,duration_minutes FROM assessment_papers WHERE paper_key LIKE '%-math-topic-%' ON CONFLICT DO NOTHING;
INSERT INTO assessment_forms(assessment_paper_id,form_key,version,mode,content_hash,status,total_marks,duration_minutes,manifest_json,published_at)
SELECT id,'online-v1',1,'online',paper_key||'-v1','published',total_marks,duration_minutes,'{"coverage":"selected_topics","officialExam":false}'::jsonb,now() FROM assessment_papers WHERE paper_key LIKE '%-math-topic-%' ON CONFLICT DO NOTHING;
INSERT INTO assessment_form_items(assessment_form_id,paper_section_id,question_version_id,position,marks)
SELECT af.id,ps.id,selected.id,selected.position,selected.max_score FROM assessment_forms af JOIN assessment_papers ap ON ap.id=af.assessment_paper_id JOIN paper_sections ps ON ps.assessment_paper_id=ap.id
CROSS JOIN LATERAL (SELECT qv.id,qv.max_score,row_number() OVER(ORDER BY right(q.canonical_key,1),q.canonical_key)::int AS position FROM questions q JOIN question_versions qv ON qv.question_id=q.id AND qv.publish_state='published' WHERE q.curriculum_id=ap.curriculum_id AND q.canonical_key LIKE '%-transfer-%' ORDER BY right(q.canonical_key,1),q.canonical_key LIMIT ap.total_marks::int) selected
WHERE ap.paper_key LIKE '%-math-topic-%' ON CONFLICT DO NOTHING;
INSERT INTO schema_migrations(version) VALUES('055_psle_topic_practice') ON CONFLICT DO NOTHING;
