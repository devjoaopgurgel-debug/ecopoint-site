-- Apply as the storage owner, in a transaction alongside the verified backfill.
DO $$ BEGIN
 IF current_database()<>'ecopoint_online_demo' THEN RAISE EXCEPTION 'Wrong demo database'; END IF;
END $$;
CREATE TABLE IF NOT EXISTS online_demo.credits (
 cycle_id uuid PRIMARY KEY REFERENCES online_demo.cycles(id),
 subject text NOT NULL, material text NOT NULL CHECK(material IN ('PET','METAL','PAPEL')),
 grams integer NOT NULL CHECK(grams>0), points integer NOT NULL CHECK(points>=0),
 credited_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS credits_person ON online_demo.credits(subject,credited_at DESC);
CREATE OR REPLACE FUNCTION online_demo.credit_completed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO online_demo.credits(cycle_id,subject,material,grams,points,credited_at)
 SELECT NEW.id,s.subject,NEW.material,NEW.weight,NEW.simulated_points,NEW.finished_at
 FROM online_demo.sessions s WHERE s.id=NEW.session_id
 ON CONFLICT(cycle_id) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION online_demo.credit_completed() FROM PUBLIC;
CREATE OR REPLACE TRIGGER credit_on_completion AFTER UPDATE OF state ON online_demo.cycles
 FOR EACH ROW WHEN (NEW.state='completed' AND OLD.state='started' AND NEW.session_id IS NOT NULL)
 EXECUTE FUNCTION online_demo.credit_completed();

CREATE TABLE IF NOT EXISTS online_demo.reward_catalog(
 code text PRIMARY KEY, name text NOT NULL, cost integer NOT NULL CHECK(cost>0)
);
INSERT INTO online_demo.reward_catalog VALUES
 ('guardiao','Cartão digital Guardião ECOPOINT',5),('embaixador','Cartão digital Embaixador ECOPOINT',12)
 ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS online_demo.reward_claims(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),subject text NOT NULL,reward text NOT NULL REFERENCES online_demo.reward_catalog(code),
 cost integer NOT NULL CHECK(cost>0),claimed_at timestamptz NOT NULL DEFAULT now(), UNIQUE(subject,reward)
);
CREATE OR REPLACE FUNCTION online_demo.claim_reward(person text,item text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE price integer; receipt uuid; available bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(person,871303));
 SELECT id INTO receipt FROM online_demo.reward_claims WHERE subject=person AND reward=item;
 IF FOUND THEN RETURN receipt; END IF;
 SELECT cost INTO STRICT price FROM online_demo.reward_catalog WHERE code=item;
 SELECT COALESCE((SELECT sum(points) FROM online_demo.credits WHERE subject=person),0)
 -COALESCE((SELECT sum(cost) FROM online_demo.reward_claims WHERE subject=person),0) INTO available;
 IF available<price THEN RAISE EXCEPTION USING ERRCODE='P1001', MESSAGE='Saldo demonstrativo insuficiente'; END IF;
 INSERT INTO online_demo.reward_claims(subject,reward,cost) VALUES(person,item,price) RETURNING id INTO receipt;
 RETURN receipt;
END $$;
REVOKE ALL ON FUNCTION online_demo.claim_reward(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION online_demo.claim_reward(text,text) TO ecopoint_demo_runtime;
GRANT SELECT ON online_demo.credits,online_demo.reward_catalog,online_demo.reward_claims TO ecopoint_demo_runtime;

CREATE OR REPLACE VIEW online_demo.progress AS
 SELECT subject,count(*)::int AS cycles,sum(grams)::bigint AS grams,sum(points)::bigint AS earned,
 count(DISTINCT material)::int AS diversity,
 count(*) FILTER(WHERE material='PET')::int AS pet,count(*) FILTER(WHERE material='METAL')::int AS metal,
 count(*) FILTER(WHERE material='PAPEL')::int AS paper FROM online_demo.credits GROUP BY subject;
CREATE OR REPLACE VIEW online_demo.badge_progress AS
 SELECT p.subject,b.code,b.label,b.value,b.goal,b.unit FROM online_demo.progress p
 CROSS JOIN LATERAL (VALUES
 ('iniciante','Eco Iniciante',p.cycles,1,'reciclagem'),
 ('pet','Primeira garrafa PET',p.pet,1,'PET'),
 ('metal','Primeira lata',p.metal,1,'lata'),
 ('papel','Primeiro papel',p.paper,1,'papel'),
 ('reciclador','Reciclador',p.diversity,3,'materiais'),
 ('amigo','Amigo do Planeta',p.cycles,5,'reciclagens'),
 ('campeao','Eco Campeão',p.earned,20,'pontos'),
 ('guardiao','Guardião Ambiental',p.grams,100,'g')
 ) b(code,label,value,goal,unit);
GRANT SELECT ON online_demo.progress,online_demo.badge_progress TO ecopoint_demo_runtime;
