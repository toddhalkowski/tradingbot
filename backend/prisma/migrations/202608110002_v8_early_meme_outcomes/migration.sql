CREATE TABLE IF NOT EXISTS v8_opportunity_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_decision_id uuid NOT NULL UNIQUE REFERENCES v8_paper_decisions(id) ON DELETE CASCADE,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  decision_status text NOT NULL,
  launch_stage text,
  rejection_rules_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  entry_observed_at timestamptz NOT NULL,
  entry_price_usd numeric(30,18),
  entry_liquidity_usd numeric(24,6),
  return_1h_percent numeric(14,6),
  return_6h_percent numeric(14,6),
  max_gain_6h_percent numeric(14,6),
  max_drawdown_6h_percent numeric(14,6),
  exit_liquidity_sufficient boolean,
  measurement_status text NOT NULL,
  eligible_for_learning boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS v8_opportunity_outcomes_status_idx
  ON v8_opportunity_outcomes(measurement_status, entry_observed_at);
