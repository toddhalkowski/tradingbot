CREATE TABLE IF NOT EXISTS pumpportal_discovery_events (
  mint_address text PRIMARY KEY,
  event_type text NOT NULL,
  signature text,
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  last_enriched_at timestamptz,
  next_enrichment_at timestamptz NOT NULL DEFAULT now(),
  admitted_at timestamptz,
  last_error text,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT pumpportal_discovery_status_check CHECK (
    status IN ('PENDING','WATCHING','ADMITTED','EXPIRED','INVALID')
  )
);

CREATE INDEX IF NOT EXISTS pumpportal_discovery_due_idx
  ON pumpportal_discovery_events(status,next_enrichment_at);
CREATE INDEX IF NOT EXISTS pumpportal_discovery_seen_idx
  ON pumpportal_discovery_events(first_seen_at DESC);
