CREATE TABLE IF NOT EXISTS candidate_discovery_source_health (
  source text PRIMARY KEY,
  consecutive_unproductive_cycles integer NOT NULL DEFAULT 0,
  cooldown_until timestamptz,
  last_cycle_at timestamptz,
  last_cycle_observed integer NOT NULL DEFAULT 0,
  last_cycle_new_qualified integer NOT NULL DEFAULT 0,
  last_cycle_existing_results integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS candidate_discovery_source_health_cooldown_idx
  ON candidate_discovery_source_health(cooldown_until);

CREATE TABLE IF NOT EXISTS candidate_discovery_funnel_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recovery_mode boolean NOT NULL DEFAULT false,
  discovered integer NOT NULL DEFAULT 0,
  selected_for_enrichment integer NOT NULL DEFAULT 0,
  enriched integer NOT NULL DEFAULT 0,
  age_valid integer NOT NULL DEFAULT 0,
  market_cap_passed integer NOT NULL DEFAULT 0,
  liquidity_passed integer NOT NULL DEFAULT 0,
  activity_passed integer NOT NULL DEFAULT 0,
  stored integer NOT NULL DEFAULT 0,
  genuinely_new integer NOT NULL DEFAULT 0,
  v4_previously_evaluated integer NOT NULL DEFAULT 0,
  lane_counts_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_counts_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS candidate_discovery_funnel_runs_created_idx
  ON candidate_discovery_funnel_runs(created_at DESC);
