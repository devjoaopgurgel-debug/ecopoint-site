DO $$ BEGIN IF current_database()<>'ecopoint_online_demo' THEN RAISE EXCEPTION 'Wrong wallet database'; END IF; END $$;
LOCK TABLE online_demo.reward_claims IN SHARE ROW EXCLUSIVE MODE;
REVOKE EXECUTE ON FUNCTION online_demo.claim_reward(text,text) FROM ecopoint_demo_runtime, PUBLIC;
CREATE OR REPLACE FUNCTION online_demo.closed_catalog() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION USING ERRCODE='P1002',MESSAGE='Catálogo de cartões encerrado'; END $$;
REVOKE ALL ON FUNCTION online_demo.closed_catalog() FROM PUBLIC;
CREATE OR REPLACE TRIGGER reject_retired_card BEFORE INSERT ON online_demo.reward_claims
 FOR EACH ROW WHEN (NEW.reward IN ('guardiao','embaixador')) EXECUTE FUNCTION online_demo.closed_catalog();
CREATE TABLE IF NOT EXISTS online_demo.card_refunds (
 claim_id uuid PRIMARY KEY REFERENCES online_demo.reward_claims(id),
 refunded_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO online_demo.card_refunds(claim_id)
 SELECT id FROM online_demo.reward_claims WHERE reward IN ('guardiao','embaixador') ON CONFLICT DO NOTHING;
GRANT SELECT ON online_demo.card_refunds TO ecopoint_demo_runtime;
CREATE OR REPLACE VIEW online_demo.card_charges AS
 SELECT c.*,f.refunded_at FROM online_demo.reward_claims c LEFT JOIN online_demo.card_refunds f ON f.claim_id=c.id;
GRANT SELECT ON online_demo.card_charges TO ecopoint_demo_runtime;
