CREATE TABLE IF NOT EXISTS execution_quote_calibrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_fill_id uuid NOT NULL UNIQUE REFERENCES paper_fills(id) ON DELETE CASCADE,
  paper_order_id uuid NOT NULL REFERENCES paper_orders(id) ON DELETE CASCADE,
  paper_position_id uuid REFERENCES paper_positions(id) ON DELETE SET NULL,
  strategy_lane text,
  side text NOT NULL,
  token_address text NOT NULL,
  quote_token_symbol text,
  requested_notional_usd numeric(24, 6) NOT NULL,
  requested_token_amount numeric(40, 12),
  market_price_usd numeric(24, 12) NOT NULL,
  price_native numeric(30, 18),
  simulated_slippage_bps integer NOT NULL,
  simulated_price_impact_bps integer NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  provider text NOT NULL DEFAULT 'JUPITER_KEYLESS',
  input_mint text,
  output_mint text,
  input_amount_raw text,
  quoted_output_amount_raw text,
  token_decimals integer,
  quoted_fill_price_usd numeric(24, 12),
  quoted_effective_slippage_bps integer,
  quoted_price_impact_bps integer,
  slippage_error_bps integer,
  price_impact_error_bps integer,
  route_count integer,
  quote_context_slot bigint,
  quote_latency_ms integer,
  quote_json jsonb,
  failure_reason text,
  attempted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS execution_quote_calibrations_status_created_idx
  ON execution_quote_calibrations(status, created_at);
CREATE INDEX IF NOT EXISTS execution_quote_calibrations_lane_side_idx
  ON execution_quote_calibrations(strategy_lane, side, created_at);
