CREATE TABLE IF NOT EXISTS candidate_market_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_address text NOT NULL,
  pair_address text NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  price_usd numeric(24, 12),
  market_cap_usd numeric(24, 2),
  liquidity_usd numeric(24, 2),
  volume_5m numeric(24, 2) NOT NULL DEFAULT 0,
  buys_5m integer NOT NULL DEFAULT 0,
  sells_5m integer NOT NULL DEFAULT 0,
  estimated_unique_buyers_5m integer NOT NULL DEFAULT 0,
  tracked_unique_buyers_15m integer NOT NULL DEFAULT 0,
  tracked_unique_sellers_15m integer NOT NULL DEFAULT 0,
  holder_count integer,
  holder_change integer,
  holder_flow text NOT NULL DEFAULT 'UNKNOWN',
  token_regime text NOT NULL,
  sol_regime text NOT NULL DEFAULT 'UNKNOWN',
  meme_market_regime text NOT NULL DEFAULT 'UNKNOWN',
  creator_risk text NOT NULL DEFAULT 'UNKNOWN',
  connected_wallet_risk text NOT NULL DEFAULT 'UNKNOWN',
  snapshot_json jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS candidate_market_snapshots_token_observed_idx
  ON candidate_market_snapshots(token_address, observed_at DESC);
CREATE INDEX IF NOT EXISTS candidate_market_snapshots_observed_idx
  ON candidate_market_snapshots(observed_at);
