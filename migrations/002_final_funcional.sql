ALTER TABLE rewards DROP CONSTRAINT rewards_cost_check, ADD CONSTRAINT rewards_cost_check CHECK (cost>=0);
ALTER TABLE redemptions DROP CONSTRAINT redemptions_cost_check, ADD CONSTRAINT redemptions_cost_check CHECK (cost>=0);
ALTER TABLE redemptions DROP CONSTRAINT redemptions_status_check, ADD CONSTRAINT redemptions_status_check CHECK (status IN ('requested','fulfilled','cancelled'));
UPDATE rewards SET active=false WHERE active;
ALTER TABLE deposits DROP CONSTRAINT deposits_status_check, ADD CONSTRAINT deposits_status_check CHECK(status IN ('confirmed','review','rejected','cancelled'));
ALTER TABLE deposits DROP CONSTRAINT deposits_origin_check, ADD CONSTRAINT deposits_origin_check CHECK(origin IN ('real','demo'));
ALTER TABLE deposits ADD COLUMN review_reason text, ADD COLUMN reviewed_by text REFERENCES "user", ADD COLUMN reviewed_at timestamptz;
ALTER TABLE machines ADD COLUMN review_threshold int NOT NULL DEFAULT 20000, ADD COLUMN max_weight int NOT NULL DEFAULT 100000,
 ADD COLUMN location text, ADD COLUMN maintenance boolean NOT NULL DEFAULT false, ADD COLUMN last_contact timestamptz,
 ADD CONSTRAINT machine_weight_limits CHECK(review_threshold BETWEEN 1 AND max_weight AND max_weight<=100000);
ALTER TABLE "user" ADD COLUMN deletion_decision text CHECK(deletion_decision IN ('resolved','declined'));
CREATE TABLE certificate_settings (id boolean PRIMARY KEY DEFAULT true CHECK(id), active boolean NOT NULL DEFAULT true);
INSERT INTO certificate_settings VALUES(true,true);
CREATE TABLE certificates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES "user", edition text NOT NULL DEFAULT '2026-feira',
 name text NOT NULL CHECK(char_length(name) BETWEEN 2 AND 120), created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','superseded','revoked')),
 signed boolean NOT NULL DEFAULT false, corrected_from uuid REFERENCES certificates,
 reason text, decision_at timestamptz
);
CREATE UNIQUE INDEX certificate_one_active ON certificates(user_id,edition) WHERE status='active';
CREATE INDEX certificate_history ON certificates(user_id,created_at DESC);
CREATE TABLE badges (id text PRIMARY KEY,name text NOT NULL,description text NOT NULL,active boolean NOT NULL DEFAULT true);
INSERT INTO badges VALUES
 ('iniciante','Eco Iniciante','O primeiro passo na experiência ECOPOINT.',true),
 ('reciclador','Reciclador','Uma lembrança de quem experimentou separar materiais.',true),
 ('guardiao','Guardião Ambiental','Para guardar a ideia de cuidar do ambiente.',true),
 ('amigo','Amigo do Planeta','Um lembrete de que cada atitude conta.',true),
 ('campeao','Eco Campeão','Um selo para celebrar sua participação.',true),
 ('embaixador','Embaixador ECOPOINT','Uma lembrança para compartilhar o projeto.',true);
CREATE TABLE badge_claims (
 user_id text NOT NULL REFERENCES "user", badge_id text NOT NULL REFERENCES badges,
 claimed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,badge_id)
);
CREATE TABLE profile_badges (
 user_id text PRIMARY KEY REFERENCES "user", badge_id text NOT NULL,
 FOREIGN KEY(user_id,badge_id) REFERENCES badge_claims
);
ALTER TABLE demo.operations DROP CONSTRAINT operations_check;
ALTER TABLE demo.operations ADD CONSTRAINT operations_result CHECK (
 (status='started' AND simulated_grams>0 AND simulated_points>=0 AND completed_at IS NULL)
 OR (status='completed' AND simulated_grams>0 AND simulated_points>=0 AND completed_at IS NOT NULL)
 OR (status='started' AND simulated_grams IS NULL AND simulated_points IS NULL AND completed_at IS NULL)
);
CREATE TABLE demo.fair_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES "user",
 qr_hash text NOT NULL, expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes'
);
CREATE TABLE demo.fair_cycles (
 id uuid PRIMARY KEY, request_id uuid NOT NULL UNIQUE, fair_session_id uuid NOT NULL REFERENCES demo.fair_sessions,
 machine_session_id uuid NOT NULL UNIQUE REFERENCES machine_sessions, material text NOT NULL REFERENCES point_rules,
 weight int NOT NULL CHECK(weight>0), grams_per_point int NOT NULL CHECK(grams_per_point>0),
 started_at timestamptz NOT NULL DEFAULT now(), state text NOT NULL DEFAULT 'started' CHECK(state IN ('started','completed','cancelled')),
 deposit_id uuid UNIQUE REFERENCES deposits
);
CREATE INDEX fair_sessions_expiration ON demo.fair_sessions(expires_at);
CREATE TABLE machine_identify_limits (machine_id uuid PRIMARY KEY REFERENCES machines, window_start timestamptz NOT NULL, count int NOT NULL);
ALTER TABLE point_entries DROP CONSTRAINT point_entries_origin_check, ADD CONSTRAINT point_entries_origin_check CHECK(origin IN ('deposit','redemption','adjustment','refund'));
