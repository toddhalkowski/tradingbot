CREATE TABLE IF NOT EXISTS wallet_token_performance (
  wallet_id uuid NOT NULL,
  token_mint text NOT NULL,
  buy_count integer NOT NULL DEFAULT 0,
  sell_count integer NOT NULL DEFAULT 0,
  estimated_buy_cost_usd numeric(24,4) NOT NULL DEFAULT 0,
  estimated_sell_proceeds_usd numeric(24,4) NOT NULL DEFAULT 0,
  estimated_net_pnl_usd numeric(24,4) NOT NULL DEFAULT 0,
  estimated_roi_percent numeric(12,4),
  first_event_at timestamptz,
  last_event_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (wallet_id, token_mint)
);
CREATE INDEX IF NOT EXISTS wallet_token_performance_wallet_pnl_idx
  ON wallet_token_performance(wallet_id, estimated_net_pnl_usd DESC);

CREATE TABLE IF NOT EXISTS wallet_regime_performance (
  wallet_id uuid NOT NULL,
  market_regime text NOT NULL,
  token_count integer NOT NULL DEFAULT 0,
  completed_outcomes integer NOT NULL DEFAULT 0,
  estimated_net_pnl_usd numeric(24,4) NOT NULL DEFAULT 0,
  win_rate numeric(8,4),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (wallet_id, market_regime)
);
