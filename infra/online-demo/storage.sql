-- Create an empty database named ecopoint_online_demo, then connect to it as its owner.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'ecopoint_online_demo' THEN RAISE EXCEPTION 'Wrong database for ECOPOINT online demo'; END IF;
END $$;
CREATE ROLE ecopoint_demo_runtime NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE CONNECT,TEMPORARY ON DATABASE ecopoint_online_demo FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE ecopoint_online_demo TO ecopoint_demo_runtime;

CREATE SCHEMA online_demo;
REVOKE ALL ON SCHEMA online_demo FROM PUBLIC;
GRANT USAGE ON SCHEMA online_demo TO ecopoint_demo_runtime;
CREATE TABLE online_demo.installation (version integer PRIMARY KEY CHECK(version=1));
INSERT INTO online_demo.installation VALUES (1);

CREATE TABLE online_demo.sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 128),
 qr_hash text NOT NULL CHECK(qr_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes'
);
CREATE TABLE online_demo.cycles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 session_id uuid REFERENCES online_demo.sessions(id),
 material text NOT NULL CHECK(material IN ('PET','METAL','PAPEL')),
 weight integer NOT NULL CHECK(weight BETWEEN 1 AND 100000),
 simulated_points integer NOT NULL CHECK(simulated_points>=0),
 state text NOT NULL DEFAULT 'started' CHECK(state IN ('started','completed','cancelled')),
 started_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz,
 CHECK((state='started')=(finished_at IS NULL))
);
CREATE INDEX online_active_by_session ON online_demo.cycles(session_id,started_at) WHERE state='started';
CREATE TABLE online_demo.identify_budget (
 id boolean PRIMARY KEY CHECK(id), minute timestamptz NOT NULL, attempts integer NOT NULL CHECK(attempts BETWEEN 0 AND 61)
);
INSERT INTO online_demo.identify_budget VALUES (true,now(),0);

GRANT SELECT ON online_demo.installation TO ecopoint_demo_runtime;
GRANT SELECT ON online_demo.sessions,online_demo.cycles,online_demo.identify_budget TO ecopoint_demo_runtime;
GRANT INSERT (subject,qr_hash) ON online_demo.sessions TO ecopoint_demo_runtime;
GRANT INSERT (request_id,session_id,material,weight,simulated_points) ON online_demo.cycles TO ecopoint_demo_runtime;
GRANT UPDATE (state,finished_at) ON online_demo.cycles TO ecopoint_demo_runtime;
GRANT UPDATE (minute,attempts) ON online_demo.identify_budget TO ecopoint_demo_runtime;
COMMIT;
