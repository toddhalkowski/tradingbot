CREATE TABLE IF NOT EXISTS candidate_discovery_sources (
  source text NOT NULL,
  token_address text NOT NULL,
  first_discovered_at timestamptz NOT NULL DEFAULT now(),
  last_discovered_at timestamptz NOT NULL DEFAULT now(),
  observation_count integer NOT NULL DEFAULT 1,
  fresh_observation_count integer NOT NULL DEFAULT 0,
  qualified_observation_count integer NOT NULL DEFAULT 0,
  was_ever_qualified boolean NOT NULL DEFAULT false,
  PRIMARY KEY (source, token_address)
);
CREATE INDEX IF NOT EXISTS candidate_discovery_sources_recent_idx
  ON candidate_discovery_sources(last_discovered_at DESC);

CREATE TABLE IF NOT EXISTS candidate_discovery_health (
  token_address text PRIMARY KEY,
  last_failure_group text,
  consecutive_failure_count integer NOT NULL DEFAULT 0,
  liquidity_failure_count integer NOT NULL DEFAULT 0,
  volume_failure_count integer NOT NULL DEFAULT 0,
  last_evaluated_at timestamptz NOT NULL DEFAULT now(),
  last_passed_at timestamptz,
  deprioritized_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS candidate_discovery_health_priority_idx
  ON candidate_discovery_health(deprioritized_until, consecutive_failure_count DESC);
