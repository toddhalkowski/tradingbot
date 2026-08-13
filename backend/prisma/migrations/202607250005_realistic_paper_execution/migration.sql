ALTER TABLE paper_orders
  ADD COLUMN IF NOT EXISTS fill_ratio numeric(8, 6),
  ADD COLUMN IF NOT EXISTS quote_age_ms integer,
  ADD COLUMN IF NOT EXISTS price_impact_bps integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS network_fee_usd numeric(24, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS routing_fee_usd numeric(24, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS execution_details_json jsonb;

ALTER TABLE paper_fills
  ADD COLUMN IF NOT EXISTS price_impact_bps integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS network_fee_usd numeric(24, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS routing_fee_usd numeric(24, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fill_ratio numeric(8, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS execution_details_json jsonb;
