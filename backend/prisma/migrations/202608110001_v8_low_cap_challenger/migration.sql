CREATE TABLE IF NOT EXISTS v8_paper_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_config_version_id uuid NOT NULL REFERENCES strategy_config_versions(id),
  paper_account_id uuid REFERENCES paper_accounts(id),
  buy_signal_id uuid REFERENCES buy_signals(id),
  paper_position_id uuid REFERENCES paper_positions(id),
  token_address text NOT NULL,
  pair_address text NOT NULL,
  decision_status text NOT NULL,
  execution_status text,
  evaluation_json jsonb NOT NULL,
  decision_schema_version text NOT NULL,
  strategy_hash text NOT NULL,
  entry_rule_hash text NOT NULL,
  exit_policy_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS v8_paper_decisions_created_idx ON v8_paper_decisions(created_at DESC);
CREATE INDEX IF NOT EXISTS v8_paper_decisions_funnel_idx ON v8_paper_decisions(decision_schema_version, decision_status, execution_status);
CREATE INDEX IF NOT EXISTS v8_paper_decisions_token_idx ON v8_paper_decisions(lower(token_address), created_at DESC);
