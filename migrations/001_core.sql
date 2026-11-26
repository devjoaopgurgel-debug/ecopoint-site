CREATE TABLE "user" (
 id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
 "emailVerified" boolean NOT NULL DEFAULT false, image text,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
 "termsVersion" text NOT NULL, role text NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
 blocked boolean NOT NULL DEFAULT false, newsletter boolean NOT NULL DEFAULT false,
 deletion_requested_at timestamptz
);
CREATE TABLE session (
 id text PRIMARY KEY, token text NOT NULL UNIQUE, "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
 "updatedAt" timestamptz NOT NULL DEFAULT now(), "ipAddress" text, "userAgent" text
);
CREATE INDEX ecopoint_session_user ON session("userId");
CREATE TABLE account (
 id text PRIMARY KEY, "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 "accountId" text NOT NULL, "providerId" text NOT NULL, "accessToken" text, "refreshToken" text,
 "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text,
 password text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE("providerId","accountId")
);
CREATE INDEX account_user ON account("userId");
CREATE TABLE verification (
 id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verify_identifier ON verification(identifier);
CREATE TABLE "rateLimit" (id text PRIMARY KEY, key text NOT NULL UNIQUE, count int NOT NULL, "lastRequest" bigint NOT NULL);
CREATE TABLE qr_identifier (
 user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
 code text NOT NULL UNIQUE CHECK(code ~ '^ECO-[A-F0-9]{32}$'), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE machines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, kind text NOT NULL CHECK(kind IN ('real','virtual')),
 active boolean NOT NULL DEFAULT true, token_hash text UNIQUE, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (kind='real' OR token_hash IS NULL)
);
CREATE TABLE point_rules (
 material text PRIMARY KEY CHECK(material IN ('PET','METAL','PAPEL')),
 grams_per_point int NOT NULL CHECK(grams_per_point BETWEEN 1 AND 100000), updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO point_rules VALUES ('PET',10,now()),('METAL',5,now()),('PAPEL',10,now());
CREATE TABLE machine_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), machine_id uuid NOT NULL REFERENCES machines,
 user_id text NOT NULL REFERENCES "user", expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE TABLE deposits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operation_id uuid NOT NULL, machine_id uuid NOT NULL REFERENCES machines,
 user_id text NOT NULL REFERENCES "user", session_id uuid NOT NULL UNIQUE REFERENCES machine_sessions,
 material text NOT NULL REFERENCES point_rules, weight int NOT NULL CHECK(weight BETWEEN 1 AND 100000),
 points int NOT NULL CHECK(points>=0), grams_per_point int NOT NULL CHECK(grams_per_point>0),
 status text NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','review')),
 origin text NOT NULL DEFAULT 'real' CHECK(origin='real'),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(machine_id,operation_id)
);
CREATE INDEX deposits_user_date ON deposits(user_id,created_at DESC);
CREATE INDEX deposits_date ON deposits(created_at DESC);
CREATE TABLE rewards (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, description text NOT NULL,
 image_url text, rules text NOT NULL, cost int NOT NULL CHECK(cost>0), stock int NOT NULL CHECK(stock>=0),
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE redemptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES "user",
 reward_id uuid NOT NULL REFERENCES rewards, request_id uuid NOT NULL, reward_name text NOT NULL,
 cost int NOT NULL CHECK(cost>0), status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','fulfilled')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,request_id)
);
CREATE INDEX redemptions_user_date ON redemptions(user_id,created_at DESC);
CREATE TABLE point_wallets (
 user_id text PRIMARY KEY REFERENCES "user", balance bigint NOT NULL DEFAULT 0 CHECK(balance>=0)
);
CREATE TABLE point_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES "user",
 amount int NOT NULL CHECK(amount<>0), origin text NOT NULL CHECK(origin IN ('deposit','redemption','adjustment')),
 reference_id uuid NOT NULL, reason text NOT NULL, status text NOT NULL DEFAULT 'confirmed' CHECK(status='confirmed'),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(origin,reference_id)
);
CREATE INDEX entries_user_date ON point_entries(user_id,created_at DESC);
CREATE TABLE audit_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id text NOT NULL REFERENCES "user",
 action text NOT NULL, target text NOT NULL, details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_date ON audit_log(created_at DESC);
CREATE SCHEMA demo;
CREATE TABLE demo.operations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL UNIQUE,
 alias text NOT NULL CHECK(alias='visitante-teste'), material text NOT NULL CHECK(material IN ('PET','METAL','PAPEL')),
 status text NOT NULL DEFAULT 'started' CHECK(status IN ('started','completed')),
 simulated_grams int, simulated_points int, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 CHECK ((status='started' AND simulated_grams IS NULL AND simulated_points IS NULL AND completed_at IS NULL) OR
        (status='completed' AND simulated_grams>0 AND simulated_points>=0 AND completed_at IS NOT NULL))
);
