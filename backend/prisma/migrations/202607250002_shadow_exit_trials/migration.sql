CREATE TABLE IF NOT EXISTS shadow_exit_trials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_position_id uuid NOT NULL REFERENCES paper_positions(id) ON DELETE CASCADE,
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  strategy_name text NOT NULL,
  status text NOT NULL DEFAULT 'OBSERVING',
  triggered_at timestamptz,
  trigger_price_usd numeric(24, 12),
  trigger_return_percent numeric(12, 4),
  hypothetical_sell_percent numeric(8, 4) NOT NULL DEFAULT 100,
  trigger_reason text,
  active_final_return_percent numeric(12, 4),
  shadow_final_return_percent numeric(12, 4),
  improvement_percent numeric(12, 4),
  completed_at timestamptz,
  metadata_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shadow_exit_trials_position_strategy_key UNIQUE (paper_position_id, strategy_name)
);

CREATE INDEX IF NOT EXISTS shadow_exit_trials_strategy_status_idx
  ON shadow_exit_trials(strategy_name, status);

CREATE INDEX IF NOT EXISTS shadow_exit_trials_completed_at_idx
  ON shadow_exit_trials(completed_at);

CREATE INDEX IF NOT EXISTS shadow_exit_trials_strategy_config_version_idx
  ON shadow_exit_trials(strategy_config_version_id);
