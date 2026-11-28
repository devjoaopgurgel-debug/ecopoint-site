-- $1 contains only account IDs checked against the identity database by the operator.
INSERT INTO online_demo.credits(cycle_id,subject,material,grams,points,credited_at)
 SELECT c.id,s.subject,c.material,c.weight,c.simulated_points,c.finished_at
 FROM online_demo.cycles c JOIN online_demo.sessions s ON s.id=c.session_id
 WHERE c.state='completed' AND c.finished_at IS NOT NULL AND s.subject=ANY($1::text[])
 ON CONFLICT(cycle_id) DO NOTHING
