DO $$ BEGIN IF current_database()<>'neondb' THEN RAISE EXCEPTION 'Wrong identity database'; END IF; END $$;
CREATE OR REPLACE FUNCTION demo_identity.display_name(person text, fingerprint text) RETURNS text
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN token ~ '^[[:alpha:]À-ž][-[:alpha:]À-ž’'']*$' THEN left(token,32) ELSE '' END
 FROM public."user" u JOIN public.qr_identifier q ON q.user_id=u.id
 CROSS JOIN LATERAL (SELECT substring(btrim(u.name) FROM '^[^[:space:]]+') AS token) AS n
 WHERE u.id=person AND NOT u.blocked AND u."emailVerified"
 AND encode(sha256(convert_to(q.code,'UTF8')),'hex')=fingerprint
 $$;
REVOKE ALL ON FUNCTION demo_identity.display_name(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION demo_identity.display_name(text,text) TO ecopoint_demo_identity;
