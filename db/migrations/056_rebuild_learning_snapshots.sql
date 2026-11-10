-- Snapshots are derived caches. Rebuild them from recent, independent,
-- confirmed evidence after retiring the incorrect ratio answer key.
WITH latest AS (
 SELECT DISTINCT ON(me.student_id,me.knowledge_node_id,q.id) me.*
 FROM mastery_evidence me
 JOIN grading_runs gr ON gr.id=me.grading_run_id AND gr.mastery_eligible=true AND gr.status='succeeded'
 JOIN learning_attempts la ON la.id=gr.attempt_id
 JOIN question_versions qv ON qv.id=la.question_version_id AND qv.publish_state='published'
 JOIN questions q ON q.id=qv.question_id
 WHERE me.status='confirmed' AND me.observed_at>=now()-interval '90 days'
 AND COALESCE(la.response_json->>'hintsUsed','0')='0'
 ORDER BY me.student_id,me.knowledge_node_id,q.id,me.observed_at DESC,me.id DESC
), ranked AS (
 SELECT *,row_number() OVER(PARTITION BY student_id,knowledge_node_id ORDER BY observed_at DESC) AS recency FROM latest
), totals AS (
 SELECT ms.id,count(r.id)::int AS n,COALESCE(sum(r.score),0) AS score,COALESCE(sum(r.max_score),0) AS max_score,avg(r.confidence) AS confidence,max(r.observed_at) AS observed
 FROM mastery_snapshots ms LEFT JOIN ranked r ON r.student_id=ms.student_id AND r.knowledge_node_id=ms.knowledge_node_id AND r.recency<=10 GROUP BY ms.id
), states AS (
 SELECT *,CASE WHEN n=0 THEN 'unseen' WHEN n>=2 AND score/NULLIF(max_score,0)>=0.8 THEN 'secure' WHEN score/NULLIF(max_score,0)<0.5 THEN 'needs_review' ELSE 'developing' END AS state FROM totals
)
UPDATE mastery_snapshots ms SET state=s.state,attempt_count=s.n,confirmed_count=s.n,score=s.score,max_score=s.max_score,ratio=s.score/NULLIF(s.max_score,0),confidence=s.confidence,last_observed_at=s.observed,
 next_review_at=s.observed+CASE s.state WHEN 'secure' THEN interval '14 days' WHEN 'needs_review' THEN interval '1 day' ELSE interval '3 days' END,updated_at=now()
FROM states s WHERE s.id=ms.id;
UPDATE review_schedule rs SET status=CASE WHEN ms.next_review_at<=now() THEN 'due' ELSE 'queued' END, due_at=COALESCE(ms.next_review_at,now()),priority=CASE ms.state WHEN 'needs_review' THEN 95 WHEN 'unseen' THEN 80 WHEN 'developing' THEN 60 ELSE 25 END,updated_at=now()
FROM mastery_snapshots ms WHERE ms.id=rs.snapshot_id AND rs.status IN ('due','queued');
INSERT INTO schema_migrations(version) VALUES('056_rebuild_learning_snapshots') ON CONFLICT DO NOTHING;
