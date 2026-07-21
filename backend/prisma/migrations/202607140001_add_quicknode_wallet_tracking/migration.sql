CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS tracked_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT NOT NULL UNIQUE,
  label TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  tracking_status TEXT NOT NULL DEFAULT 'pending',
  last_signature TEXT,
  last_backfilled_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  sol_balance NUMERIC(30, 12),
  total_trades INTEGER NOT NULL DEFAULT 0,
  win_rate NUMERIC(8, 4),
  average_roi NUMERIC(12, 4),
  realized_pnl NUMERIC(24, 2),
  unrealized_pnl NUMERIC(24, 2),
  confidence_score INTEGER,
  risk_score INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tracked_wallets_is_active_idx ON tracked_wallets(is_active);
CREATE INDEX IF NOT EXISTS tracked_wallets_tracking_status_idx ON tracked_wallets(tracking_status);
CREATE INDEX IF NOT EXISTS tracked_wallets_last_seen_at_idx ON tracked_wallets(last_seen_at);

CREATE TABLE IF NOT EXISTS wallet_token_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES tracked_wallets(id) ON DELETE CASCADE,
  token_mint TEXT NOT NULL,
  token_symbol TEXT,
  token_name TEXT,
  amount NUMERIC(40, 12),
  decimals INTEGER,
  ui_amount NUMERIC(40, 12),
  price_usd NUMERIC(24, 12),
  value_usd NUMERIC(24, 2),
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wallet_token_balances_wallet_mint_unique UNIQUE(wallet_id, token_mint)
);

CREATE INDEX IF NOT EXISTS wallet_token_balances_wallet_id_idx ON wallet_token_balances(wallet_id);
CREATE INDEX IF NOT EXISTS wallet_token_balances_token_mint_idx ON wallet_token_balances(token_mint);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES tracked_wallets(id) ON DELETE CASCADE,
  signature TEXT NOT NULL UNIQUE,
  slot BIGINT,
  block_time TIMESTAMPTZ,
  fee_lamports BIGINT,
  status TEXT NOT NULL DEFAULT 'unknown',
  raw_transaction_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_transactions_wallet_id_idx ON wallet_transactions(wallet_id);
CREATE INDEX IF NOT EXISTS wallet_transactions_block_time_idx ON wallet_transactions(block_time);

CREATE TABLE IF NOT EXISTS wallet_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES tracked_wallets(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES wallet_transactions(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  token_mint TEXT,
  token_symbol TEXT,
  token_name TEXT,
  amount NUMERIC(40, 12),
  price_usd NUMERIC(24, 12),
  value_usd NUMERIC(24, 2),
  sol_change NUMERIC(30, 12),
  quote_token TEXT,
  parser_confidence INTEGER NOT NULL DEFAULT 0,
  dex_screener_url TEXT,
  pair_address TEXT,
  market_cap NUMERIC(24, 2),
  liquidity_usd NUMERIC(24, 2),
  volume_24h NUMERIC(24, 2),
  event_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_events_wallet_id_idx ON wallet_events(wallet_id);
CREATE INDEX IF NOT EXISTS wallet_events_token_mint_idx ON wallet_events(token_mint);
CREATE INDEX IF NOT EXISTS wallet_events_event_type_idx ON wallet_events(event_type);
CREATE INDEX IF NOT EXISTS wallet_events_event_time_idx ON wallet_events(event_time DESC);

CREATE TABLE IF NOT EXISTS wallet_tracking_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID REFERENCES tracked_wallets(id) ON DELETE SET NULL,
  event_signature TEXT,
  quicknode_fetch_ms INTEGER NOT NULL DEFAULT 0,
  parse_ms INTEGER NOT NULL DEFAULT 0,
  dex_enrichment_ms INTEGER NOT NULL DEFAULT 0,
  telegram_ms INTEGER NOT NULL DEFAULT 0,
  db_save_ms INTEGER NOT NULL DEFAULT 0,
  total_pipeline_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_tracking_metrics_wallet_id_idx ON wallet_tracking_metrics(wallet_id);
CREATE INDEX IF NOT EXISTS wallet_tracking_metrics_created_at_idx ON wallet_tracking_metrics(created_at DESC);

CREATE TABLE IF NOT EXISTS wallet_tracking_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID REFERENCES tracked_wallets(id) ON DELETE SET NULL,
  address TEXT,
  signature TEXT,
  source TEXT NOT NULL,
  error_code TEXT,
  error_message TEXT NOT NULL,
  raw_error_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_tracking_errors_wallet_id_idx ON wallet_tracking_errors(wallet_id);
CREATE INDEX IF NOT EXISTS wallet_tracking_errors_address_idx ON wallet_tracking_errors(address);
CREATE INDEX IF NOT EXISTS wallet_tracking_errors_source_idx ON wallet_tracking_errors(source);
CREATE INDEX IF NOT EXISTS wallet_tracking_errors_created_at_idx ON wallet_tracking_errors(created_at DESC);
