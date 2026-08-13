ALTER TABLE entry_risk_models
  ADD COLUMN IF NOT EXISTS strategy_hash TEXT,
  ADD COLUMN IF NOT EXISTS dataset_hash TEXT,
  ADD COLUMN IF NOT EXISTS feature_schema_version TEXT;

CREATE INDEX IF NOT EXISTS entry_risk_models_cohort_identity_idx
  ON entry_risk_models(strategy_hash, dataset_hash, model_name, created_at DESC);
