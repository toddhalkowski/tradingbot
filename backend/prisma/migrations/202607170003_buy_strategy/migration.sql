CREATE TABLE IF NOT EXISTS buy_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id text NOT NULL DEFAULT 'solana',
  token_address text NOT NULL,
  pair_address text NOT NULL,
  token_name text,
  token_symbol text,
  dex_id text,
  dex_screener_url text,
  signal_type text NOT NULL DEFAULT 'BUY_SIGNAL',
  recommendation text NOT NULL,
  buy_score integer NOT NULL DEFAULT 0,
  risk_level text NOT NULL DEFAULT 'high',
  setup_type text NOT NULL DEFAULT 'NONE',
  suggested_position_usd numeric(24, 2),
  status text NOT NULL DEFAULT 'preview',
  rejection_reason text,
  price_usd numeric(24, 12),
  market_cap numeric(24, 2),
  fdv numeric(24, 2),
  liquidity_usd numeric(24, 2),
  volume_5m numeric(24, 2),
  volume_1h numeric(24, 2),
  volume_6h numeric(24, 2),
  volume_24h numeric(24, 2),
  buys_5m integer,
  sells_5m integer,
  buys_1h integer,
  sells_1h integer,
  price_change_5m numeric(12, 4),
  price_change_1h numeric(12, 4),
  price_change_6h numeric(12, 4),
  price_change_24h numeric(12, 4),
  pair_created_at timestamptz,
  pair_age_minutes integer,
  smart_wallet_buys_15m integer NOT NULL DEFAULT 0,
  smart_wallet_buys_30m integer NOT NULL DEFAULT 0,
  smart_wallet_buys_2h integer NOT NULL DEFAULT 0,
  smart_wallet_sells_30m integer NOT NULL DEFAULT 0,
  smart_wallet_sells_2h integer NOT NULL DEFAULT 0,
  smart_wallet_net_flow_usd numeric(24, 2) NOT NULL DEFAULT 0,
  average_smart_wallet_score numeric(8, 4),
  highest_smart_wallet_score integer,
  smart_wallet_confirmation_level text NOT NULL DEFAULT 'none',
  market_cap_score integer NOT NULL DEFAULT 0,
  liquidity_score integer NOT NULL DEFAULT 0,
  volume_score integer NOT NULL DEFAULT 0,
  transaction_score integer NOT NULL DEFAULT 0,
  momentum_score integer NOT NULL DEFAULT 0,
  pair_age_score integer NOT NULL DEFAULT 0,
  smart_wallet_score integer NOT NULL DEFAULT 0,
  data_quality_score integer NOT NULL DEFAULT 0,
  risk_penalty integer NOT NULL DEFAULT 0,
  planned_stop_loss_percent numeric(8, 4) NOT NULL DEFAULT -30,
  planned_take_profit_1_percent numeric(8, 4) NOT NULL DEFAULT 100,
  planned_take_profit_1_size_percent numeric(8, 4) NOT NULL DEFAULT 40,
  planned_take_profit_2_percent numeric(8, 4) NOT NULL DEFAULT 200,
  planned_take_profit_2_size_percent numeric(8, 4) NOT NULL DEFAULT 30,
  planned_take_profit_3_percent numeric(8, 4) NOT NULL DEFAULT 400,
  planned_take_profit_3_size_percent numeric(8, 4) NOT NULL DEFAULT 20,
  planned_moonbag_percent numeric(8, 4) NOT NULL DEFAULT 10,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS buy_signals_created_at_idx ON buy_signals(created_at DESC);
CREATE INDEX IF NOT EXISTS buy_signals_token_address_idx ON buy_signals(token_address);
CREATE INDEX IF NOT EXISTS buy_signals_pair_address_idx ON buy_signals(pair_address);
CREATE INDEX IF NOT EXISTS buy_signals_recommendation_idx ON buy_signals(recommendation);
CREATE INDEX IF NOT EXISTS buy_signals_score_idx ON buy_signals(buy_score DESC);

CREATE TABLE IF NOT EXISTS buy_signal_reasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buy_signal_id uuid NOT NULL REFERENCES buy_signals(id) ON DELETE CASCADE,
  reason_type text NOT NULL,
  severity text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS buy_signal_reasons_buy_signal_id_idx ON buy_signal_reasons(buy_signal_id);

CREATE TABLE IF NOT EXISTS buy_strategy_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  evaluated_tokens integer NOT NULL DEFAULT 0,
  buy_now_count integer NOT NULL DEFAULT 0,
  strong_watch_count integer NOT NULL DEFAULT 0,
  watch_count integer NOT NULL DEFAULT 0,
  rejected_count integer NOT NULL DEFAULT 0,
  error_count integer NOT NULL DEFAULT 0,
  average_score numeric(8, 4),
  status text NOT NULL DEFAULT 'running',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS buy_strategy_runs_created_at_idx ON buy_strategy_runs(created_at DESC);

CREATE TABLE IF NOT EXISTS paper_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buy_signal_id uuid REFERENCES buy_signals(id) ON DELETE SET NULL,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  entry_price numeric(24, 12) NOT NULL,
  entry_market_cap numeric(24, 2),
  entry_liquidity numeric(24, 2),
  entry_time timestamptz NOT NULL DEFAULT now(),
  position_size_usd numeric(24, 2) NOT NULL,
  status text NOT NULL DEFAULT 'OPEN',
  current_price numeric(24, 12),
  current_value_usd numeric(24, 2),
  max_price_after_entry numeric(24, 12),
  max_gain_multiple numeric(12, 4),
  max_drawdown_percent numeric(12, 4),
  hit_2x_at timestamptz,
  hit_3x_at timestamptz,
  hit_5x_at timestamptz,
  stopped_out_at timestamptz,
  exited_at timestamptz,
  exit_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS paper_trades_buy_signal_id_idx ON paper_trades(buy_signal_id);
CREATE INDEX IF NOT EXISTS paper_trades_token_address_idx ON paper_trades(token_address);
CREATE INDEX IF NOT EXISTS paper_trades_status_idx ON paper_trades(status);
