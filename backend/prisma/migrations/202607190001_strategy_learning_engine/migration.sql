CREATE TABLE IF NOT EXISTS strategy_config_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version int NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  config_json jsonb NOT NULL,
  source text NOT NULL DEFAULT 'system',
  status text NOT NULL DEFAULT 'DRAFT',
  created_from_version_id uuid,
  created_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  deactivated_at timestamptz,
  approved_by text,
  notes text
);

CREATE INDEX IF NOT EXISTS strategy_config_versions_status_idx ON strategy_config_versions(status);
CREATE INDEX IF NOT EXISTS strategy_config_versions_created_at_idx ON strategy_config_versions(created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS strategy_config_versions_one_active_idx
  ON strategy_config_versions(status)
  WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS trade_feature_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_position_id uuid NOT NULL REFERENCES paper_positions(id) ON DELETE CASCADE,
  buy_signal_id uuid REFERENCES buy_signals(id) ON DELETE SET NULL,
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  snapshot_type text NOT NULL,
  features_json jsonb NOT NULL,
  market_features_json jsonb NOT NULL,
  smart_wallet_features_json jsonb NOT NULL,
  strategy_features_json jsonb NOT NULL,
  risk_features_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (paper_position_id, snapshot_type)
);

CREATE INDEX IF NOT EXISTS trade_feature_snapshots_paper_position_id_idx ON trade_feature_snapshots(paper_position_id);
CREATE INDEX IF NOT EXISTS trade_feature_snapshots_strategy_config_version_id_idx ON trade_feature_snapshots(strategy_config_version_id);
CREATE INDEX IF NOT EXISTS trade_feature_snapshots_created_at_idx ON trade_feature_snapshots(created_at DESC);

CREATE TABLE IF NOT EXISTS trade_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_position_id uuid NOT NULL UNIQUE REFERENCES paper_positions(id) ON DELETE CASCADE,
  buy_signal_id uuid REFERENCES buy_signals(id) ON DELETE SET NULL,
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  outcome_label text NOT NULL,
  final_return_percent numeric(12,4) NOT NULL DEFAULT 0,
  final_return_multiple numeric(12,4) NOT NULL DEFAULT 1,
  realized_pnl_usd numeric(24,2) NOT NULL DEFAULT 0,
  max_gain_percent numeric(12,4) NOT NULL DEFAULT 0,
  max_gain_multiple numeric(12,4) NOT NULL DEFAULT 1,
  max_drawdown_percent numeric(12,4) NOT NULL DEFAULT 0,
  time_to_max_gain_minutes int,
  time_to_2x_minutes int,
  time_to_3x_minutes int,
  time_to_5x_minutes int,
  hold_time_minutes int NOT NULL DEFAULT 0,
  exit_reason text,
  did_hit_2x boolean NOT NULL DEFAULT false,
  did_hit_3x boolean NOT NULL DEFAULT false,
  did_hit_5x boolean NOT NULL DEFAULT false,
  did_stop_out boolean NOT NULL DEFAULT false,
  did_emergency_exit boolean NOT NULL DEFAULT false,
  did_smart_wallet_dump_before_exit boolean NOT NULL DEFAULT false,
  did_liquidity_collapse boolean NOT NULL DEFAULT false,
  did_volume_die boolean NOT NULL DEFAULT false,
  was_entry_overextended boolean NOT NULL DEFAULT false,
  was_liquidity_too_low boolean NOT NULL DEFAULT false,
  was_smart_wallet_confirmation_useful boolean NOT NULL DEFAULT false,
  was_momentum_useful boolean NOT NULL DEFAULT false,
  was_exit_good boolean NOT NULL DEFAULT false,
  was_exit_too_early boolean NOT NULL DEFAULT false,
  was_exit_too_late boolean NOT NULL DEFAULT false,
  trade_quality_score int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trade_outcomes_strategy_config_version_id_idx ON trade_outcomes(strategy_config_version_id);
CREATE INDEX IF NOT EXISTS trade_outcomes_outcome_label_idx ON trade_outcomes(outcome_label);
CREATE INDEX IF NOT EXISTS trade_outcomes_created_at_idx ON trade_outcomes(created_at DESC);

CREATE TABLE IF NOT EXISTS strategy_learning_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  analyzed_trade_count int NOT NULL DEFAULT 0,
  training_trade_count int NOT NULL DEFAULT 0,
  validation_trade_count int NOT NULL DEFAULT 0,
  window_name text NOT NULL DEFAULT 'all',
  status text NOT NULL DEFAULT 'running',
  generated_suggestion_count int NOT NULL DEFAULT 0,
  accepted_suggestion_count int NOT NULL DEFAULT 0,
  rejected_suggestion_count int NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS strategy_learning_runs_started_at_idx ON strategy_learning_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS strategy_learning_runs_status_idx ON strategy_learning_runs(status);

CREATE TABLE IF NOT EXISTS strategy_performance_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  window_name text NOT NULL,
  trade_count int NOT NULL DEFAULT 0,
  win_rate numeric(8,4) NOT NULL DEFAULT 0,
  hit_2x_rate numeric(8,4) NOT NULL DEFAULT 0,
  hit_3x_rate numeric(8,4) NOT NULL DEFAULT 0,
  hit_5x_rate numeric(8,4) NOT NULL DEFAULT 0,
  stop_loss_rate numeric(8,4) NOT NULL DEFAULT 0,
  emergency_exit_rate numeric(8,4) NOT NULL DEFAULT 0,
  false_positive_rate numeric(8,4) NOT NULL DEFAULT 0,
  average_return_percent numeric(12,4) NOT NULL DEFAULT 0,
  median_return_percent numeric(12,4) NOT NULL DEFAULT 0,
  average_max_gain_percent numeric(12,4) NOT NULL DEFAULT 0,
  average_max_drawdown_percent numeric(12,4) NOT NULL DEFAULT 0,
  profit_factor numeric(12,4) NOT NULL DEFAULT 0,
  expectancy_usd numeric(24,2) NOT NULL DEFAULT 0,
  expectancy_percent numeric(12,4) NOT NULL DEFAULT 0,
  average_hold_minutes numeric(12,4) NOT NULL DEFAULT 0,
  best_trade_percent numeric(12,4) NOT NULL DEFAULT 0,
  worst_trade_percent numeric(12,4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS strategy_performance_metrics_strategy_config_version_id_idx ON strategy_performance_metrics(strategy_config_version_id);
CREATE INDEX IF NOT EXISTS strategy_performance_metrics_window_name_idx ON strategy_performance_metrics(window_name);
CREATE INDEX IF NOT EXISTS strategy_performance_metrics_created_at_idx ON strategy_performance_metrics(created_at DESC);

CREATE TABLE IF NOT EXISTS feature_performance_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  feature_name text NOT NULL,
  feature_bucket text NOT NULL,
  trade_count int NOT NULL DEFAULT 0,
  win_rate numeric(8,4) NOT NULL DEFAULT 0,
  hit_2x_rate numeric(8,4) NOT NULL DEFAULT 0,
  average_return_percent numeric(12,4) NOT NULL DEFAULT 0,
  average_max_gain_percent numeric(12,4) NOT NULL DEFAULT 0,
  average_max_drawdown_percent numeric(12,4) NOT NULL DEFAULT 0,
  stop_loss_rate numeric(8,4) NOT NULL DEFAULT 0,
  false_positive_rate numeric(8,4) NOT NULL DEFAULT 0,
  contribution_score numeric(12,4) NOT NULL DEFAULT 0,
  confidence_score numeric(8,4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (strategy_config_version_id, feature_name, feature_bucket)
);

CREATE INDEX IF NOT EXISTS feature_performance_stats_feature_name_idx ON feature_performance_stats(feature_name);

CREATE TABLE IF NOT EXISTS wallet_signal_performance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid,
  wallet_address text NOT NULL,
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  signals_contributed int NOT NULL DEFAULT 0,
  paper_trades_influenced int NOT NULL DEFAULT 0,
  win_rate numeric(8,4) NOT NULL DEFAULT 0,
  average_return_percent numeric(12,4) NOT NULL DEFAULT 0,
  average_max_gain_percent numeric(12,4) NOT NULL DEFAULT 0,
  average_drawdown_percent numeric(12,4) NOT NULL DEFAULT 0,
  false_positive_count int NOT NULL DEFAULT 0,
  stop_loss_count int NOT NULL DEFAULT 0,
  reliability_score numeric(8,4) NOT NULL DEFAULT 50,
  influence_score numeric(8,4) NOT NULL DEFAULT 0,
  last_updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wallet_address, strategy_config_version_id)
);

CREATE INDEX IF NOT EXISTS wallet_signal_performance_wallet_address_idx ON wallet_signal_performance(wallet_address);

CREATE TABLE IF NOT EXISTS strategy_improvement_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  suggested_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  suggestion_type text NOT NULL,
  parameter_name text NOT NULL,
  current_value jsonb,
  suggested_value jsonb,
  reason text NOT NULL,
  supporting_data_json jsonb NOT NULL,
  affected_metric text,
  confidence_score int NOT NULL DEFAULT 0,
  sample_size int NOT NULL DEFAULT 0,
  expected_impact text,
  risk_level text NOT NULL DEFAULT 'low',
  status text NOT NULL DEFAULT 'DRAFT',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  applied_at timestamptz,
  rejected_at timestamptz,
  notes text
);

CREATE INDEX IF NOT EXISTS strategy_improvement_suggestions_status_idx ON strategy_improvement_suggestions(status);
CREATE INDEX IF NOT EXISTS strategy_improvement_suggestions_parameter_name_idx ON strategy_improvement_suggestions(parameter_name);
CREATE INDEX IF NOT EXISTS strategy_improvement_suggestions_created_at_idx ON strategy_improvement_suggestions(created_at DESC);

CREATE TABLE IF NOT EXISTS shadow_strategy_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  active_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  shadow_config_version_id uuid REFERENCES strategy_config_versions(id) ON DELETE SET NULL,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  buy_signal_id uuid REFERENCES buy_signals(id) ON DELETE SET NULL,
  active_decision text NOT NULL,
  shadow_decision text NOT NULL,
  active_score int NOT NULL DEFAULT 0,
  shadow_score int NOT NULL DEFAULT 0,
  active_would_buy boolean NOT NULL DEFAULT false,
  shadow_would_buy boolean NOT NULL DEFAULT false,
  actual_outcome_if_available text,
  estimated_difference_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shadow_strategy_results_shadow_config_version_id_idx ON shadow_strategy_results(shadow_config_version_id);
CREATE INDEX IF NOT EXISTS shadow_strategy_results_buy_signal_id_idx ON shadow_strategy_results(buy_signal_id);
CREATE INDEX IF NOT EXISTS shadow_strategy_results_created_at_idx ON shadow_strategy_results(created_at DESC);
