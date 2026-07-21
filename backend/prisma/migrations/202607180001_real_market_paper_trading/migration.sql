CREATE TABLE IF NOT EXISTS paper_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT 'Default Paper Account',
  starting_balance_usd numeric(24,2) NOT NULL DEFAULT 250,
  cash_balance_usd numeric(24,2) NOT NULL DEFAULT 250,
  open_position_value_usd numeric(24,2) NOT NULL DEFAULT 0,
  realized_pnl_usd numeric(24,2) NOT NULL DEFAULT 0,
  unrealized_pnl_usd numeric(24,2) NOT NULL DEFAULT 0,
  total_equity_usd numeric(24,2) NOT NULL DEFAULT 250,
  max_open_positions int NOT NULL DEFAULT 5,
  max_position_size_usd numeric(24,2) NOT NULL DEFAULT 20,
  max_daily_buys int NOT NULL DEFAULT 5,
  max_daily_loss_usd numeric(24,2) NOT NULL DEFAULT 30,
  max_total_exposure_usd numeric(24,2) NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS paper_accounts_one_active_idx
  ON paper_accounts (is_active)
  WHERE is_active = true;

ALTER TABLE buy_signals
  ADD COLUMN IF NOT EXISTS paper_trade_status text NOT NULL DEFAULT 'NOT_PROCESSED',
  ADD COLUMN IF NOT EXISTS paper_position_id uuid,
  ADD COLUMN IF NOT EXISTS paper_processed_at timestamptz;

CREATE INDEX IF NOT EXISTS buy_signals_paper_trade_status_idx ON buy_signals (paper_trade_status);
CREATE INDEX IF NOT EXISTS buy_signals_paper_position_id_idx ON buy_signals (paper_position_id);

ALTER TABLE paper_positions
  ADD COLUMN IF NOT EXISTS paper_account_id uuid,
  ADD COLUMN IF NOT EXISTS buy_signal_id uuid,
  ADD COLUMN IF NOT EXISTS token_name text,
  ADD COLUMN IF NOT EXISTS token_symbol text,
  ADD COLUMN IF NOT EXISTS dex_screener_url text,
  ADD COLUMN IF NOT EXISTS average_entry_price_usd numeric(24,12),
  ADD COLUMN IF NOT EXISTS current_price_usd numeric(24,12),
  ADD COLUMN IF NOT EXISTS initial_position_size_usd numeric(24,2),
  ADD COLUMN IF NOT EXISTS remaining_position_size_usd numeric(24,2),
  ADD COLUMN IF NOT EXISTS initial_token_amount numeric(40,12),
  ADD COLUMN IF NOT EXISTS remaining_token_amount numeric(40,12),
  ADD COLUMN IF NOT EXISTS unrealized_pnl_usd numeric(24,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unrealized_pnl_percent numeric(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_price_usd numeric(24,12),
  ADD COLUMN IF NOT EXISTS min_price_usd numeric(24,12),
  ADD COLUMN IF NOT EXISTS max_gain_percent numeric(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_drawdown_percent numeric(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS entry_market_cap numeric(24,2),
  ADD COLUMN IF NOT EXISTS entry_liquidity_usd numeric(24,2),
  ADD COLUMN IF NOT EXISTS entry_volume_1h numeric(24,2),
  ADD COLUMN IF NOT EXISTS current_market_cap numeric(24,2),
  ADD COLUMN IF NOT EXISTS current_liquidity_usd numeric(24,2),
  ADD COLUMN IF NOT EXISTS current_volume_1h numeric(24,2),
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS exit_reason text;

ALTER TABLE paper_positions
  ADD CONSTRAINT paper_positions_paper_account_id_fkey
  FOREIGN KEY (paper_account_id) REFERENCES paper_accounts(id) ON DELETE SET NULL;

ALTER TABLE paper_positions
  ADD CONSTRAINT paper_positions_buy_signal_id_fkey
  FOREIGN KEY (buy_signal_id) REFERENCES buy_signals(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS paper_positions_paper_account_id_idx ON paper_positions (paper_account_id);
CREATE INDEX IF NOT EXISTS paper_positions_buy_signal_id_idx ON paper_positions (buy_signal_id);
CREATE INDEX IF NOT EXISTS paper_positions_opened_at_idx ON paper_positions (opened_at DESC);

CREATE TABLE IF NOT EXISTS paper_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_account_id uuid NOT NULL REFERENCES paper_accounts(id) ON DELETE CASCADE,
  buy_signal_id uuid REFERENCES buy_signals(id) ON DELETE SET NULL,
  position_id uuid REFERENCES paper_positions(id) ON DELETE SET NULL,
  chain_id text NOT NULL DEFAULT 'solana',
  token_address text NOT NULL,
  pair_address text NOT NULL,
  token_name text,
  token_symbol text,
  side text NOT NULL,
  order_type text NOT NULL DEFAULT 'PAPER_MARKET',
  status text NOT NULL DEFAULT 'PENDING',
  requested_size_usd numeric(24,2),
  requested_token_amount numeric(40,12),
  market_price_usd numeric(24,12),
  simulated_fill_price_usd numeric(24,12),
  simulated_slippage_bps int NOT NULL DEFAULT 0,
  simulated_fee_usd numeric(24,2),
  filled_size_usd numeric(24,2),
  filled_token_amount numeric(40,12),
  rejection_reason text,
  strategy_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  filled_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS paper_orders_status_idx ON paper_orders (status);
CREATE INDEX IF NOT EXISTS paper_orders_token_address_idx ON paper_orders (token_address);
CREATE INDEX IF NOT EXISTS paper_orders_created_at_idx ON paper_orders (created_at DESC);
CREATE INDEX IF NOT EXISTS paper_orders_position_id_idx ON paper_orders (position_id);

CREATE TABLE IF NOT EXISTS paper_fills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_order_id uuid NOT NULL REFERENCES paper_orders(id) ON DELETE CASCADE,
  paper_position_id uuid REFERENCES paper_positions(id) ON DELETE SET NULL,
  side text NOT NULL,
  fill_price_usd numeric(24,12) NOT NULL,
  fill_size_usd numeric(24,2) NOT NULL,
  fill_token_amount numeric(40,12) NOT NULL,
  fee_usd numeric(24,2) NOT NULL DEFAULT 0,
  slippage_bps int NOT NULL DEFAULT 0,
  market_price_usd numeric(24,12) NOT NULL,
  market_snapshot_json jsonb,
  filled_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS paper_fills_paper_position_id_idx ON paper_fills (paper_position_id);

CREATE TABLE IF NOT EXISTS paper_sell_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_position_id uuid NOT NULL UNIQUE REFERENCES paper_positions(id) ON DELETE CASCADE,
  stop_loss_percent numeric(8,4) NOT NULL DEFAULT -30,
  emergency_stop_percent numeric(8,4) NOT NULL DEFAULT -45,
  trailing_stop_active boolean NOT NULL DEFAULT false,
  trailing_stop_activation_percent numeric(8,4) NOT NULL DEFAULT 100,
  trailing_stop_distance_percent numeric(8,4) NOT NULL DEFAULT 35,
  take_profit_1_multiple numeric(8,4) NOT NULL DEFAULT 2,
  take_profit_1_sell_percent numeric(8,4) NOT NULL DEFAULT 40,
  take_profit_1_hit boolean NOT NULL DEFAULT false,
  take_profit_1_hit_at timestamptz,
  take_profit_2_multiple numeric(8,4) NOT NULL DEFAULT 3,
  take_profit_2_sell_percent numeric(8,4) NOT NULL DEFAULT 30,
  take_profit_2_hit boolean NOT NULL DEFAULT false,
  take_profit_2_hit_at timestamptz,
  take_profit_3_multiple numeric(8,4) NOT NULL DEFAULT 5,
  take_profit_3_sell_percent numeric(8,4) NOT NULL DEFAULT 20,
  take_profit_3_hit boolean NOT NULL DEFAULT false,
  take_profit_3_hit_at timestamptz,
  moonbag_percent numeric(8,4) NOT NULL DEFAULT 10,
  moonbag_enabled boolean NOT NULL DEFAULT true,
  max_hold_minutes int NOT NULL DEFAULT 1440,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS paper_trade_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_position_id uuid REFERENCES paper_positions(id) ON DELETE SET NULL,
  paper_order_id uuid REFERENCES paper_orders(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  price_usd numeric(24,12),
  pnl_usd numeric(24,2),
  pnl_percent numeric(12,4),
  token_amount numeric(40,12),
  position_size_usd numeric(24,2),
  metadata_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS paper_trade_events_paper_position_id_idx ON paper_trade_events (paper_position_id);
CREATE INDEX IF NOT EXISTS paper_trade_events_created_at_idx ON paper_trade_events (created_at DESC);

CREATE TABLE IF NOT EXISTS paper_trade_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_account_id uuid NOT NULL REFERENCES paper_accounts(id) ON DELETE CASCADE,
  date date NOT NULL,
  total_trades int NOT NULL DEFAULT 0,
  wins int NOT NULL DEFAULT 0,
  losses int NOT NULL DEFAULT 0,
  win_rate numeric(8,4) NOT NULL DEFAULT 0,
  realized_pnl_usd numeric(24,2) NOT NULL DEFAULT 0,
  unrealized_pnl_usd numeric(24,2) NOT NULL DEFAULT 0,
  average_return_percent numeric(12,4) NOT NULL DEFAULT 0,
  best_trade_percent numeric(12,4) NOT NULL DEFAULT 0,
  worst_trade_percent numeric(12,4) NOT NULL DEFAULT 0,
  max_drawdown_percent numeric(12,4) NOT NULL DEFAULT 0,
  hit_2x_count int NOT NULL DEFAULT 0,
  hit_3x_count int NOT NULL DEFAULT 0,
  hit_5x_count int NOT NULL DEFAULT 0,
  stopped_out_count int NOT NULL DEFAULT 0,
  emergency_exit_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (paper_account_id, date)
);

CREATE INDEX IF NOT EXISTS paper_trade_metrics_date_idx ON paper_trade_metrics (date DESC);

INSERT INTO paper_accounts (name)
SELECT 'Default Paper Account'
WHERE NOT EXISTS (SELECT 1 FROM paper_accounts WHERE is_active = true);
