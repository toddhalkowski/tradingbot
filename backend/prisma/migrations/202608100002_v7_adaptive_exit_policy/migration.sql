ALTER TABLE paper_sell_plan
  ADD COLUMN IF NOT EXISTS exit_template_name TEXT,
  ADD COLUMN IF NOT EXISTS exit_policy_schema_version TEXT,
  ADD COLUMN IF NOT EXISTS exit_policy_hash TEXT,
  ADD COLUMN IF NOT EXISTS exit_selection_factors_json JSONB,
  ADD COLUMN IF NOT EXISTS exit_selection_reasons_json JSONB,
  ADD COLUMN IF NOT EXISTS failed_breakout_exit_percent NUMERIC(8,4),
  ADD COLUMN IF NOT EXISTS post_tp1_floor_percent NUMERIC(8,4),
  ADD COLUMN IF NOT EXISTS liquidity_deterioration_exit_percent NUMERIC(8,4);
