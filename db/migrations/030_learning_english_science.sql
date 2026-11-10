-- Alpha learning content for PSLE English and Science. These are
-- platform-owned seed items so the same diagnostic, practice, mastery and
-- review pipeline can be exercised across the three primary subjects.

INSERT INTO curricula(stage, grade, subject, subject_level, syllabus_version, exam_year, title, status)
VALUES
    ('p6', 'primary_6', 'english', 'standard', 'psle-english-2026', 2026, 'PSLE English Alpha', 'published'),
    ('p6', 'primary_6', 'science', 'standard', 'psle-science-2026', 2026, 'PSLE Science Alpha', 'published')
ON CONFLICT (stage, grade, subject, syllabus_version, exam_year) DO UPDATE SET
    title = EXCLUDED.title, status = EXCLUDED.status, updated_at = now();

INSERT INTO knowledge_nodes(curriculum_id, node_key, title, description, node_type)
SELECT c.id, seed.node_key, seed.title, seed.description, 'skill'
FROM curricula c
JOIN (VALUES
    ('english', 'comprehension-inference', 'Comprehension and inference', 'Use details in a passage to infer meaning and choose the best-supported conclusion.'),
    ('english', 'grammar-editing', 'Grammar and editing', 'Recognise accurate sentence structure, agreement and word choice in context.'),
    ('english', 'writing-organisation', 'Writing organisation', 'Build a clear sequence with an opening, supporting detail and purposeful ending.'),
    ('science', 'energy-transfer', 'Energy and change', 'Explain common energy transfers and connect observations to a testable explanation.'),
    ('science', 'systems-interactions', 'Systems and interactions', 'Describe how parts of a system interact and predict an observable outcome.'),
    ('science', 'scientific-investigation', 'Scientific investigation', 'Plan a fair test, identify variables and record observations consistently.')
) AS seed(subject, node_key, title, description) ON seed.subject = c.subject
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.status = 'published'
  AND c.syllabus_version IN ('psle-english-2026', 'psle-science-2026')
ON CONFLICT (curriculum_id, node_key) DO UPDATE SET
    title = EXCLUDED.title, description = EXCLUDED.description;

INSERT INTO questions(curriculum_id, canonical_key)
SELECT c.id, seed.canonical_key
FROM curricula c
JOIN (VALUES
    ('english', 'comprehension-001'), ('english', 'comprehension-002'), ('english', 'comprehension-003'),
    ('english', 'grammar-001'), ('english', 'grammar-002'), ('english', 'grammar-003'),
    ('english', 'writing-001'), ('english', 'writing-002'), ('english', 'writing-003'),
    ('science', 'energy-001'), ('science', 'energy-002'), ('science', 'energy-003'),
    ('science', 'systems-001'), ('science', 'systems-002'), ('science', 'systems-003'),
    ('science', 'investigation-001'), ('science', 'investigation-002'), ('science', 'investigation-003')
) AS seed(subject, canonical_key) ON seed.subject = c.subject
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.status = 'published'
  AND c.syllabus_version IN ('psle-english-2026', 'psle-science-2026')
ON CONFLICT (curriculum_id, canonical_key) DO NOTHING;

INSERT INTO question_versions(question_id, version, item_type, stem, options_json, answer_json, max_score, estimated_minutes, difficulty, scoring_method, rubric_version, publish_state)
SELECT q.id, 1, seed.item_type, seed.stem, seed.options_json::jsonb, seed.answer_json::jsonb,
       seed.max_score, seed.estimated_minutes, seed.difficulty, seed.scoring_method, NULLIF(seed.rubric_version, ''), 'published'
FROM questions q
JOIN curricula c ON c.id = q.curriculum_id
JOIN (VALUES
    ('english', 'comprehension-001', 'mcq', 'Read: Maya packed an umbrella after seeing dark clouds. Which conclusion is best supported?', '[{"id":"A","label":"Maya expected rain."},{"id":"B","label":"Maya disliked sunny weather."},{"id":"C","label":"Maya forgot her homework."},{"id":"D","label":"Maya was travelling overseas."}]', '{"value":"A"}', 1, 4, 'easy', 'exact', ''),
    ('english', 'grammar-001', 'mcq', 'Choose the correct word: The group of pupils ___ ready for the presentation.', '[{"id":"A","label":"are"},{"id":"B","label":"is"},{"id":"C","label":"were"},{"id":"D","label":"be"}]', '{"value":"B"}', 1, 4, 'easy', 'exact', ''),
    ('english', 'writing-001', 'mcq', 'Which sentence gives the clearest opening for a story about helping a neighbour?', '[{"id":"A","label":"I helped my neighbour on Saturday morning."},{"id":"B","label":"Things happened and it was good."},{"id":"C","label":"There were many things."},{"id":"D","label":"It was very, very nice."}]', '{"value":"A"}', 1, 4, 'medium', 'exact', ''),
    ('english', 'comprehension-002', 'mcq', 'A notice says, “The library closes at 4 pm on Friday for maintenance.” What should a pupil do?', '[{"id":"A","label":"Return books after 4 pm."},{"id":"B","label":"Visit before 4 pm or on another day."},{"id":"C","label":"Ask the library to stay open all night."},{"id":"D","label":"Bring more books to the library."}]', '{"value":"B"}', 1, 4, 'medium', 'exact', ''),
    ('english', 'grammar-002', 'mcq', 'Choose the best sentence.', '[{"id":"A","label":"She walk to school every day."},{"id":"B","label":"She walks to school every day."},{"id":"C","label":"She walking to school every day."},{"id":"D","label":"She walked to school every day tomorrow."}]', '{"value":"B"}', 1, 4, 'medium', 'exact', ''),
    ('english', 'writing-002', 'mcq', 'Which order makes a clear set of instructions for planting a seed?', '[{"id":"A","label":"Water it, plant it, then make a hole."},{"id":"B","label":"Make a hole, place the seed, cover it and water it."},{"id":"C","label":"Cover it, water it and find a seed later."},{"id":"D","label":"Water the pot before choosing where to plant."}]', '{"value":"B"}', 1, 4, 'medium', 'exact', ''),
    ('english', 'writing-003', 'short_answer', 'Write two or three sentences about a helpful action. Include a clear opening and one supporting detail.', '[]', '{"criteria":["uses a clear opening","includes a supporting detail"]}', 2, 6, 'medium', 'rubric', 'english-p6-writing-v1'),
    ('science', 'energy-001', 'mcq', 'A torch changes stored chemical energy in its battery mainly into which form of energy?', '[{"id":"A","label":"Light energy"},{"id":"B","label":"Sound energy only"},{"id":"C","label":"Gravitational energy"},{"id":"D","label":"Nuclear energy"}]', '{"value":"A"}', 1, 4, 'easy', 'exact', ''),
    ('science', 'systems-001', 'mcq', 'A plant has broad leaves. Which is the most likely function of the leaves?', '[{"id":"A","label":"To absorb sunlight for making food"},{"id":"B","label":"To hold the plant to the soil"},{"id":"C","label":"To protect the roots from water"},{"id":"D","label":"To produce sound"}]', '{"value":"A"}', 1, 4, 'easy', 'exact', ''),
    ('science', 'investigation-001', 'mcq', 'To compare which paper towel absorbs the most water, what should stay the same?', '[{"id":"A","label":"The amount of water used"},{"id":"B","label":"The brand being tested"},{"id":"C","label":"The result"},{"id":"D","label":"The conclusion"}]', '{"value":"A"}', 1, 4, 'easy', 'exact', ''),
    ('science', 'energy-002', 'mcq', 'A metal spoon feels warmer after being left in hot soup. What has happened?', '[{"id":"A","label":"Thermal energy moved from the soup to the spoon."},{"id":"B","label":"The spoon created cold energy."},{"id":"C","label":"The soup stopped having energy."},{"id":"D","label":"The spoon became a light source."}]', '{"value":"A"}', 1, 4, 'medium', 'exact', ''),
    ('science', 'systems-002', 'mcq', 'Why does a bicycle slow down when a rider stops pedalling on a flat road?', '[{"id":"A","label":"Friction and air resistance oppose the motion."},{"id":"B","label":"The bicycle gains more fuel."},{"id":"C","label":"Gravity disappears."},{"id":"D","label":"The wheels stop touching the road."}]', '{"value":"A"}', 1, 4, 'medium', 'exact', ''),
    ('science', 'investigation-002', 'mcq', 'A pupil measures plant height every Monday. Which tool is most suitable?', '[{"id":"A","label":"Ruler"},{"id":"B","label":"Stopwatch"},{"id":"C","label":"Thermometer"},{"id":"D","label":"Compass"}]', '{"value":"A"}', 1, 4, 'medium', 'exact', ''),
    ('science', 'investigation-003', 'short_answer', 'Explain how you would make a fair test to compare two paper towels. Include the variable you would measure and how you would record observations.', '[]', '{"criteria":["identifies a fair test variable","describes how to record observations"]}', 2, 6, 'medium', 'rubric', 'science-p6-investigation-v1')
) AS seed(subject, canonical_key, item_type, stem, options_json, answer_json, max_score, estimated_minutes, difficulty, scoring_method, rubric_version)
  ON seed.canonical_key = q.canonical_key AND seed.subject = c.subject
WHERE c.stage = 'p6' AND c.grade = 'primary_6' AND c.status = 'published'
  AND c.syllabus_version IN ('psle-english-2026', 'psle-science-2026')
ON CONFLICT (question_id, version) DO NOTHING;

INSERT INTO question_version_nodes(question_version_id, knowledge_node_id)
SELECT qv.id, kn.id
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id
JOIN curricula c ON c.id = q.curriculum_id
JOIN knowledge_nodes kn ON kn.curriculum_id = c.id
WHERE c.stage = 'p6' AND c.grade = 'primary_6'
  AND c.syllabus_version IN ('psle-english-2026', 'psle-science-2026')
  AND kn.node_key = CASE
      WHEN c.subject = 'english' AND q.canonical_key LIKE 'comprehension-%' THEN 'comprehension-inference'
      WHEN c.subject = 'english' AND q.canonical_key LIKE 'grammar-%' THEN 'grammar-editing'
      WHEN c.subject = 'english' AND q.canonical_key LIKE 'writing-%' THEN 'writing-organisation'
      WHEN c.subject = 'science' AND q.canonical_key LIKE 'energy-%' THEN 'energy-transfer'
      WHEN c.subject = 'science' AND q.canonical_key LIKE 'systems-%' THEN 'systems-interactions'
      WHEN c.subject = 'science' AND q.canonical_key LIKE 'investigation-%' THEN 'scientific-investigation'
  END
ON CONFLICT DO NOTHING;

INSERT INTO content_rights(question_version_id, rights_holder, licence, use_scope, territory, status)
SELECT qv.id, 'Singapore Education Navigator', 'Platform-owned Alpha subject seed', 'platform_owned', 'SG', 'active'
FROM question_versions qv
JOIN questions q ON q.id = qv.question_id
JOIN curricula c ON c.id = q.curriculum_id
WHERE c.stage = 'p6' AND c.grade = 'primary_6'
  AND c.syllabus_version IN ('psle-english-2026', 'psle-science-2026')
ON CONFLICT (question_version_id) DO UPDATE SET status = 'active';

INSERT INTO schema_migrations(version) VALUES ('030_learning_english_science')
ON CONFLICT DO NOTHING;
