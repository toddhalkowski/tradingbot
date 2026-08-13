-- Prospective-only learning identity and research evidence. Historical rows are
-- preserved and explicitly remain outside the corrected V5 cohort.
ALTER TABLE v5_paper_decisions
  ADD COLUMN IF NOT EXISTS decision_schema_version text,
  ADD COLUMN IF NOT EXISTS strategy_hash text,
  ADD COLUMN IF NOT EXISTS entry_rule_hash text,
  ADD COLUMN IF NOT EXISTS exit_policy_hash text,
  ADD COLUMN IF NOT EXISTS paper_account_id uuid REFERENCES paper_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS timeline_version text,
  ADD COLUMN IF NOT EXISTS replay_version text,
  ADD COLUMN IF NOT EXISTS identity_complete boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS v5_paper_decisions_identity_idx
  ON v5_paper_decisions(decision_schema_version, identity_complete, created_at);

CREATE TABLE IF NOT EXISTS learning_opportunity_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_decision_id uuid NOT NULL UNIQUE REFERENCES v5_paper_decisions(id) ON DELETE CASCADE,
  strategy_config_version_id uuid NOT NULL REFERENCES strategy_config_versions(id) ON DELETE RESTRICT,
  evidence_schema_version text NOT NULL,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  decision_status text NOT NULL,
  rejection_rules_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  entry_observed_at timestamptz NOT NULL,
  entry_price_usd numeric(24,12) NOT NULL,
  entry_liquidity_usd numeric(24,2),
  return_1h_percent numeric(12,4),
  return_6h_percent numeric(12,4),
  max_gain_6h_percent numeric(12,4),
  max_drawdown_6h_percent numeric(12,4),
  exit_liquidity_sufficient boolean,
  measurement_status text NOT NULL DEFAULT 'PENDING',
  feature_completeness_percent numeric(8,4),
  regime text NOT NULL DEFAULT 'UNKNOWN',
  missing_reasons_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligible_for_learning boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS learning_opportunity_outcomes_status_idx
  ON learning_opportunity_outcomes(measurement_status, entry_observed_at);

CREATE TABLE IF NOT EXISTS learning_source_value_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_config_version_id uuid NOT NULL REFERENCES strategy_config_versions(id) ON DELETE CASCADE,
  dataset_hash text NOT NULL,
  source_name text NOT NULL,
  sample_count integer NOT NULL,
  coverage_percent numeric(8,4) NOT NULL,
  net_return_with_source_percent numeric(12,4),
  net_return_without_source_percent numeric(12,4),
  severe_loss_with_source_percent numeric(12,4),
  severe_loss_without_source_percent numeric(12,4),
  incremental_value_percent numeric(12,4),
  estimated_cost_usd numeric(12,4),
  cost_per_useful_observation_usd numeric(12,4),
  status text NOT NULL DEFAULT 'RESEARCH_ONLY',
  result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(strategy_config_version_id, dataset_hash, source_name)
);

