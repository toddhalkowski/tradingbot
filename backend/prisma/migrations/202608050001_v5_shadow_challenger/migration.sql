ALTER TABLE shadow_exit_trials
  ADD COLUMN IF NOT EXISTS shadow_max_drawdown_percent numeric(12, 4);
