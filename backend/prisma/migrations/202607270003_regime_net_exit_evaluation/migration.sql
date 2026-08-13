ALTER TABLE shadow_exit_trials
  ADD COLUMN IF NOT EXISTS entry_regime text NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN IF NOT EXISTS active_execution_cost_percent numeric(12, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shadow_execution_cost_percent numeric(12, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS active_net_return_percent numeric(12, 4),
  ADD COLUMN IF NOT EXISTS shadow_net_return_percent numeric(12, 4),
  ADD COLUMN IF NOT EXISTS replay_snapshot_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS replay_version text;

CREATE INDEX IF NOT EXISTS shadow_exit_trials_strategy_regime_idx
  ON shadow_exit_trials(strategy_name, entry_regime, status);
