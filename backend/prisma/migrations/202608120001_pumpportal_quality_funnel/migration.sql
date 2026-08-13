ALTER TABLE pumpportal_discovery_events
  ADD COLUMN IF NOT EXISTS dex_matched_at timestamptz,
  ADD COLUMN IF NOT EXISTS approaching_band_at timestamptz,
  ADD COLUMN IF NOT EXISTS entered_v8_band_at timestamptz,
  ADD COLUMN IF NOT EXISTS four_snapshot_ready_at timestamptz,
  ADD COLUMN IF NOT EXISTS v8_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS traded_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_profitable_at timestamptz,
  ADD COLUMN IF NOT EXISTS initial_market_cap_usd numeric,
  ADD COLUMN IF NOT EXISTS initial_liquidity_usd numeric,
  ADD COLUMN IF NOT EXISTS initial_volume_5m_usd numeric,
  ADD COLUMN IF NOT EXISTS initial_txns_5m integer,
  ADD COLUMN IF NOT EXISTS creator_address text,
  ADD COLUMN IF NOT EXISTS event_quality_json jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS pumpportal_discovery_type_status_due_idx
  ON pumpportal_discovery_events(event_type,status,next_enrichment_at);

CREATE TABLE IF NOT EXISTS pumpportal_discovery_source_counters (
  event_type text PRIMARY KEY,
  received_count bigint NOT NULL DEFAULT 0,
  sampled_count bigint NOT NULL DEFAULT 0,
  last_received_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
