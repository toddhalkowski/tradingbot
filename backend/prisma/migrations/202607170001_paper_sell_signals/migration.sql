CREATE TABLE IF NOT EXISTS paper_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_wallet text NOT NULL,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  chain_id text NOT NULL DEFAULT 'solana',
  dex_id text,
  entry_ts timestamptz NOT NULL,
  entry_price_usd numeric(24, 12) NOT NULL,
  quantity numeric(40, 12) NOT NULL,
  notional_usd numeric(24, 2) NOT NULL,
  status text NOT NULL DEFAULT 'OPEN',
  tp1_hit boolean NOT NULL DEFAULT false,
  peak_price_usd numeric(24, 12),
  peak_liquidity_usd numeric(24, 2),
  exit_ts timestamptz,
  exit_price_usd numeric(24, 12),
  realized_pnl_usd numeric(24, 2),
  realized_return_pct numeric(12, 4),
  rule_version text NOT NULL DEFAULT 'HYBRID_MEME_MICRO_POSITION_EXIT_V1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS paper_positions_status_idx ON paper_positions(status);
CREATE INDEX IF NOT EXISTS paper_positions_token_address_idx ON paper_positions(token_address);
CREATE INDEX IF NOT EXISTS paper_positions_pair_address_idx ON paper_positions(pair_address);
CREATE INDEX IF NOT EXISTS paper_positions_source_wallet_idx ON paper_positions(source_wallet);
CREATE INDEX IF NOT EXISTS paper_positions_entry_ts_idx ON paper_positions(entry_ts);

CREATE TABLE IF NOT EXISTS pair_metric_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_address text NOT NULL,
  pair_address text NOT NULL,
  chain_id text NOT NULL DEFAULT 'solana',
  price_usd numeric(24, 12) NOT NULL,
  liquidity_usd numeric(24, 2),
  market_cap numeric(24, 2),
  fdv numeric(24, 2),
  volume_5m numeric(24, 2) NOT NULL DEFAULT 0,
  volume_1h numeric(24, 2) NOT NULL DEFAULT 0,
  volume_24h numeric(24, 2) NOT NULL DEFAULT 0,
  buys_5m integer NOT NULL DEFAULT 0,
  sells_5m integer NOT NULL DEFAULT 0,
  buys_1h integer NOT NULL DEFAULT 0,
  sells_1h integer NOT NULL DEFAULT 0,
  price_change_5m numeric(12, 4) NOT NULL DEFAULT 0,
  price_change_1h numeric(12, 4) NOT NULL DEFAULT 0,
  smart_wallet_buys_5m integer NOT NULL DEFAULT 0,
  smart_wallet_sells_5m integer NOT NULL DEFAULT 0,
  observed_at timestamptz NOT NULL DEFAULT now(),
  raw_payload_json jsonb
);

CREATE INDEX IF NOT EXISTS pair_metric_snapshots_token_address_idx ON pair_metric_snapshots(token_address);
CREATE INDEX IF NOT EXISTS pair_metric_snapshots_pair_address_idx ON pair_metric_snapshots(pair_address);
CREATE INDEX IF NOT EXISTS pair_metric_snapshots_observed_at_idx ON pair_metric_snapshots(observed_at);
CREATE INDEX IF NOT EXISTS pair_metric_snapshots_token_observed_idx ON pair_metric_snapshots(token_address, observed_at);

CREATE TABLE IF NOT EXISTS sell_signal_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_position_id uuid NOT NULL REFERENCES paper_positions(id) ON DELETE CASCADE,
  signal_type text NOT NULL,
  action text NOT NULL,
  confidence numeric(8, 4) NOT NULL,
  reason_json jsonb NOT NULL,
  suggested_exit_pct numeric(8, 4),
  simulated_fill_price_usd numeric(24, 12),
  rule_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sell_signal_events_position_idx ON sell_signal_events(paper_position_id);
CREATE INDEX IF NOT EXISTS sell_signal_events_signal_type_idx ON sell_signal_events(signal_type);
CREATE INDEX IF NOT EXISTS sell_signal_events_action_idx ON sell_signal_events(action);
CREATE INDEX IF NOT EXISTS sell_signal_events_created_at_idx ON sell_signal_events(created_at);

CREATE TABLE IF NOT EXISTS backtest_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_version text NOT NULL,
  dataset_range_start timestamptz,
  dataset_range_end timestamptz,
  position_count integer NOT NULL DEFAULT 0,
  average_return_pct numeric(12, 4),
  median_return_pct numeric(12, 4),
  win_rate numeric(8, 4),
  max_drawdown_pct numeric(12, 4),
  report_json jsonb,
  status text NOT NULL DEFAULT 'queued',
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS backtest_runs_created_at_idx ON backtest_runs(created_at);
CREATE INDEX IF NOT EXISTS backtest_runs_status_idx ON backtest_runs(status);
