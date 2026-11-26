-- Apply only on the existing neondb, with its owner, after approval.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'neondb' OR to_regclass('public.ecopoint_fair_installation') IS NOT NULL THEN
  RAISE EXCEPTION 'Wrong database for ECOPOINT online identity';
 END IF;
END $$;

CREATE ROLE ecopoint_demo_identity NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA demo_identity;
REVOKE ALL ON SCHEMA demo_identity FROM PUBLIC;

CREATE FUNCTION demo_identity.resolve(qr text) RETURNS text
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp
 AS $$
 SELECT u.id
 FROM public.qr_identifier q JOIN public."user" u ON u.id=q.user_id
 WHERE length(qr)=36 AND qr ~ '^ECO-[A-F0-9]{32}$' AND q.code=qr AND NOT u.blocked AND u."emailVerified"
 $$;
CREATE FUNCTION demo_identity.valid(subject text, fingerprint text) RETURNS boolean
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp
 AS $$
 SELECT EXISTS(
  SELECT FROM public.qr_identifier q JOIN public."user" u ON u.id=q.user_id
  WHERE u.id=subject AND NOT u.blocked AND u."emailVerified"
   AND encode(sha256(convert_to(q.code,'UTF8')),'hex')=fingerprint
 )
 $$;

REVOKE ALL ON FUNCTION demo_identity.resolve(text),demo_identity.valid(text,text) FROM PUBLIC;
GRANT CONNECT ON DATABASE neondb TO ecopoint_demo_identity;
GRANT USAGE ON SCHEMA demo_identity TO ecopoint_demo_identity;
GRANT EXECUTE ON FUNCTION demo_identity.resolve(text),demo_identity.valid(text,text) TO ecopoint_demo_identity;
-- Fail before accepting credentials if existing PUBLIC grants expose application data.
DO $$ DECLARE role_name text; table_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['ecopoint_demo_identity','ecopoint_demo_runtime'] LOOP
  IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname=role_name) THEN
   RAISE EXCEPTION 'Install the online demo storage role first';
  END IF;
  IF has_schema_privilege(role_name,'public','CREATE') OR has_database_privilege(role_name,'neondb','CREATE') THEN
   RAISE EXCEPTION 'An online demo role can create persistent production objects';
  END IF;
  FOREACH table_name IN ARRAY ARRAY['public."user"','public.qr_identifier','public.point_wallets','public.point_entries','public.deposits'] LOOP
   IF has_table_privilege(role_name,table_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN
    RAISE EXCEPTION 'An online demo role has unexpected table access in production';
   END IF;
  END LOOP;
 END LOOP;
END $$;
COMMIT;
