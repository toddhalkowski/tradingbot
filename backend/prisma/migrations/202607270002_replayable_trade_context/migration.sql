ALTER TABLE buy_signals
  ADD COLUMN IF NOT EXISTS decision_context_json jsonb;

ALTER TABLE candidate_market_snapshots
  ADD COLUMN IF NOT EXISTS actual_unique_participants_5m integer,
  ADD COLUMN IF NOT EXISTS participant_sample_size integer,
  ADD COLUMN IF NOT EXISTS participant_source text;

CREATE TABLE IF NOT EXISTS position_market_timeline (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_position_id uuid NOT NULL REFERENCES paper_positions(id) ON DELETE CASCADE,
  token_address text NOT NULL,
  pair_address text NOT NULL,
  observed_at timestamptz NOT NULL,
  sequence_number bigint NOT NULL,
  event_type text NOT NULL DEFAULT 'MARKET_OBSERVATION',
  market_snapshot_json jsonb NOT NULL,
  intelligence_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  participant_context_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL,
  source_observation_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (paper_position_id, sequence_number),
  UNIQUE (paper_position_id, source, source_observation_id)
);

CREATE INDEX IF NOT EXISTS position_market_timeline_position_observed_idx
  ON position_market_timeline(paper_position_id, observed_at ASC);
CREATE INDEX IF NOT EXISTS position_market_timeline_token_observed_idx
  ON position_market_timeline(token_address, observed_at ASC);
