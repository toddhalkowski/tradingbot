CREATE TABLE IF NOT EXISTS x_evidence_experiment_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL UNIQUE REFERENCES x_profile_token_calls(id) ON DELETE CASCADE,
  post_id text NOT NULL,
  author_id text NOT NULL,
  token_address text NOT NULL,
  token_symbol text,
  association_type text NOT NULL,
  post_type text NOT NULL,
  cohort_version text NOT NULL,
  mentioned_at timestamptz NOT NULL,
  detected_at timestamptz NOT NULL,
  detection_latency_seconds integer NOT NULL,
  measurement_status text NOT NULL DEFAULT 'PENDING',
  reliable_anchor boolean,
  timing_classification text,
  timing_confidence text,
  coordinated boolean NOT NULL DEFAULT false,
  net_return_5m_percent numeric(12,4),
  net_return_15m_percent numeric(12,4),
  net_return_1h_percent numeric(12,4),
  net_return_6h_percent numeric(12,4),
  net_return_24h_percent numeric(12,4),
  exit_liquidity_sufficient_1h boolean,
  exit_liquidity_sufficient_6h boolean,
  exit_liquidity_sufficient_24h boolean,
  maximum_drawdown_percent numeric(12,4),
  independently_eligible boolean NOT NULL DEFAULT false,
  strategy_influence_allowed boolean NOT NULL DEFAULT false,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS x_evidence_experiment_author_idx
  ON x_evidence_experiment_calls(author_id, measurement_status, mentioned_at);
CREATE INDEX IF NOT EXISTS x_evidence_experiment_cohort_idx
  ON x_evidence_experiment_calls(cohort_version, mentioned_at);

