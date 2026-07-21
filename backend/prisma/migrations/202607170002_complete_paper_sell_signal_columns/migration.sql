ALTER TABLE pair_metric_snapshots
  ADD COLUMN IF NOT EXISTS dex_id text,
  ADD COLUMN IF NOT EXISTS pair_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS volume_6h numeric(24, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS price_change_6h numeric(12, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS price_change_24h numeric(12, 4) NOT NULL DEFAULT 0;

ALTER TABLE sell_signal_events
  ADD COLUMN IF NOT EXISTS token_address text,
  ADD COLUMN IF NOT EXISTS pair_address text,
  ADD COLUMN IF NOT EXISTS evaluated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS price_usd numeric(24, 12),
  ADD COLUMN IF NOT EXISTS liquidity_usd numeric(24, 2),
  ADD COLUMN IF NOT EXISTS wallet_sell_cluster_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expected_slippage_bps integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS latency_ms integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS sell_signal_events_token_address_idx ON sell_signal_events(token_address);
CREATE INDEX IF NOT EXISTS sell_signal_events_pair_address_idx ON sell_signal_events(pair_address);
CREATE INDEX IF NOT EXISTS sell_signal_events_evaluated_at_idx ON sell_signal_events(evaluated_at);

ALTER TABLE backtest_runs
  ADD COLUMN IF NOT EXISTS rule_version text,
  ADD COLUMN IF NOT EXISTS started_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS trades_evaluated integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS avg_return_pct numeric(12, 4),
  ADD COLUMN IF NOT EXISTS avg_time_to_exit_minutes numeric(12, 4),
  ADD COLUMN IF NOT EXISTS avg_slippage_bps numeric(12, 4),
  ADD COLUMN IF NOT EXISTS realized_pnl_usd numeric(24, 2),
  ADD COLUMN IF NOT EXISTS opportunity_cost_avg_pct numeric(12, 4);

UPDATE backtest_runs
SET rule_version = COALESCE(rule_version, strategy_version),
    started_at = COALESCE(started_at, created_at),
    trades_evaluated = COALESCE(NULLIF(trades_evaluated, 0), position_count),
    avg_return_pct = COALESCE(avg_return_pct, average_return_pct)
WHERE rule_version IS NULL OR started_at IS NULL OR avg_return_pct IS NULL;
