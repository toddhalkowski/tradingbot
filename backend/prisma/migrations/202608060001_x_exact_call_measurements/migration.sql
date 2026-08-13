ALTER TABLE x_profile_token_calls
  ADD COLUMN posting_price_usd numeric(24,12),
  ADD COLUMN posting_liquidity_usd numeric(24,2),
  ADD COLUMN posting_market_observed_at timestamp(3),
  ADD COLUMN posting_anchor_distance_seconds integer,
  ADD COLUMN return_5m_percent numeric(12,4),
  ADD COLUMN return_15m_percent numeric(12,4),
  ADD COLUMN net_return_5m_percent numeric(12,4),
  ADD COLUMN net_return_15m_percent numeric(12,4),
  ADD COLUMN exit_liquidity_sufficient_5m boolean,
  ADD COLUMN exit_liquidity_sufficient_15m boolean,
  ADD COLUMN exit_liquidity_sufficient_1h boolean,
  ADD COLUMN exit_liquidity_sufficient_6h boolean,
  ADD COLUMN exit_liquidity_sufficient_24h boolean,
  ADD COLUMN exit_liquidity_reason_5m text,
  ADD COLUMN exit_liquidity_reason_15m text,
  ADD COLUMN exit_liquidity_reason_1h text,
  ADD COLUMN exit_liquidity_reason_6h text,
  ADD COLUMN exit_liquidity_reason_24h text,
  ADD COLUMN measurement_completeness_status text NOT NULL DEFAULT 'INSUFFICIENT_DATA',
  ADD COLUMN measurement_missing_horizons text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN measurement_failure_reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN measurement_last_attempt_at timestamp(3);

CREATE INDEX x_profile_calls_measurement_completeness_idx
  ON x_profile_token_calls(measurement_completeness_status, mentioned_at);
