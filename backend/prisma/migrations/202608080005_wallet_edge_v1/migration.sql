ALTER TABLE wallet_signal_performance
  ADD COLUMN IF NOT EXISTS evidence_version text NOT NULL DEFAULT 'legacy-token-overlap-v1',
  ADD COLUMN IF NOT EXISTS audit_only boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS unique_signal_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS matched_entry_count integer NOT NULL DEFAULT 0;

UPDATE wallet_signal_performance
SET audit_only=true, evidence_version='legacy-token-overlap-v1'
WHERE evidence_version IS NULL OR evidence_version='legacy-token-overlap-v1';

CREATE TABLE IF NOT EXISTS wallet_edge_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_event_id uuid NOT NULL UNIQUE REFERENCES wallet_events(id) ON DELETE CASCADE,
  wallet_id uuid NOT NULL REFERENCES tracked_wallets(id) ON DELETE CASCADE,
  wallet_address text NOT NULL,
  wallet_state_at_signal text NOT NULL,
  token_address text NOT NULL,
  pair_address text,
  signal_at timestamptz NOT NULL,
  detected_at timestamptz NOT NULL,
  detection_latency_seconds integer NOT NULL,
  parser_confidence integer NOT NULL,
  entry_price_usd numeric(24,12),
  entry_liquidity_usd numeric(24,2),
  entry_market_cap_usd numeric(24,2),
  cohort_version text NOT NULL DEFAULT 'prospective-wallet-edge-v1',
  measurement_status text NOT NULL DEFAULT 'PENDING',
  return_5m_percent numeric(12,4),
  return_15m_percent numeric(12,4),
  return_1h_percent numeric(12,4),
  return_6h_percent numeric(12,4),
  return_24h_percent numeric(12,4),
  net_return_5m_percent numeric(12,4),
  net_return_15m_percent numeric(12,4),
  net_return_1h_percent numeric(12,4),
  net_return_6h_percent numeric(12,4),
  net_return_24h_percent numeric(12,4),
  max_gain_percent numeric(12,4),
  max_drawdown_percent numeric(12,4),
  exit_liquidity_sufficient_1h boolean,
  timing_classification text,
  missing_reasons text[] NOT NULL DEFAULT '{}',
  strategy_influence_allowed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wallet_edge_calls_wallet_idx ON wallet_edge_calls(wallet_id, signal_at DESC);
CREATE INDEX IF NOT EXISTS wallet_edge_calls_due_idx ON wallet_edge_calls(measurement_status, signal_at);
CREATE INDEX IF NOT EXISTS wallet_edge_calls_token_idx ON wallet_edge_calls(token_address, signal_at DESC);

CREATE TABLE IF NOT EXISTS wallet_edge_promotion_approvals (
  wallet_id uuid PRIMARY KEY REFERENCES tracked_wallets(id) ON DELETE CASCADE,
  approved_by text NOT NULL,
  evidence_version text NOT NULL,
  evidence_snapshot_json jsonb NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  notes text
);

CREATE TABLE IF NOT EXISTS wallet_rejection_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reason text NOT NULL,
  window_started_at timestamptz NOT NULL,
  window_ended_at timestamptz NOT NULL,
  rejection_count integer NOT NULL,
  unique_wallet_count integer NOT NULL,
  sample_wallet_addresses text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(reason, window_started_at)
);
