ALTER TABLE strategy_learning_runs
  ADD COLUMN IF NOT EXISTS result_json JSONB,
  ADD COLUMN IF NOT EXISTS strategy_hash TEXT,
  ADD COLUMN IF NOT EXISTS feature_schema_version TEXT,
  ADD COLUMN IF NOT EXISTS dataset_hash TEXT;

CREATE INDEX IF NOT EXISTS strategy_learning_runs_dataset_hash_idx
  ON strategy_learning_runs(dataset_hash);
