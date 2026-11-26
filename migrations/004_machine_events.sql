CREATE TABLE machine_events (
 machine_id uuid NOT NULL REFERENCES machines,
 event_id uuid NOT NULL,
 code text NOT NULL CHECK(code ~ '^[A-Z][A-Z0-9_]{2,39}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(machine_id,event_id)
);
CREATE INDEX machine_event_recent ON machine_events(machine_id,created_at DESC);
