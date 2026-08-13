CREATE TABLE IF NOT EXISTS entry_risk_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  model_name text NOT NULL,
  role text NOT NULL DEFAULT 'CHALLENGER',
  status text NOT NULL DEFAULT 'TRAINED',
  feature_names_json jsonb NOT NULL,
  coefficients_json jsonb NOT NULL,
  calibration_json jsonb NOT NULL,
  training_start_at timestamptz,
  training_end_at timestamptz,
  training_count integer NOT NULL DEFAULT 0,
  calibration_count integer NOT NULL DEFAULT 0,
  validation_count integer NOT NULL DEFAULT 0,
  validation_metrics_json jsonb NOT NULL,
  explanation_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS entry_risk_models_strategy_created_idx
  ON entry_risk_models(strategy_config_version_id, created_at DESC);
CREATE INDEX IF NOT EXISTS entry_risk_models_role_status_idx
  ON entry_risk_models(role, status);

CREATE TABLE IF NOT EXISTS entry_risk_model_predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id uuid NOT NULL REFERENCES entry_risk_models(id) ON DELETE CASCADE,
  paper_position_id uuid NOT NULL REFERENCES paper_positions(id) ON DELETE CASCADE,
  dataset_partition text NOT NULL,
  predicted_risk numeric(10, 6) NOT NULL,
  actual_risk boolean NOT NULL,
  explanation_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (model_id, paper_position_id)
);

CREATE INDEX IF NOT EXISTS entry_risk_model_predictions_model_partition_idx
  ON entry_risk_model_predictions(model_id, dataset_partition);
