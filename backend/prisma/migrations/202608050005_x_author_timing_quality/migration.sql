ALTER TABLE x_narrative_posts
  ADD COLUMN IF NOT EXISTS coordination_flags text[] NOT NULL DEFAULT '{}';

ALTER TABLE x_profile_token_calls
  ADD COLUMN IF NOT EXISTS return_before_post_percent numeric(12,4),
  ADD COLUMN IF NOT EXISTS minutes_to_breakout integer,
  ADD COLUMN IF NOT EXISTS max_gain_after_post_percent numeric(12,4),
  ADD COLUMN IF NOT EXISTS max_drawdown_after_post_percent numeric(12,4),
  ADD COLUMN IF NOT EXISTS minutes_to_peak integer,
  ADD COLUMN IF NOT EXISTS timing_classification text,
  ADD COLUMN IF NOT EXISTS timing_confidence text,
  ADD COLUMN IF NOT EXISTS timing_snapshot_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS timing_reasons text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS timing_measurement_version text,
  ADD COLUMN IF NOT EXISTS timing_measured_at timestamptz;

ALTER TABLE x_profile_reputations
  ADD COLUMN IF NOT EXISTS early_discovery_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS breakout_confirmation_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_amplifier_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS timing_measured_call_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS author_timing_classification text,
  ADD COLUMN IF NOT EXISTS author_timing_classified_at timestamptz;

CREATE INDEX IF NOT EXISTS x_profile_token_calls_timing_classification_idx
  ON x_profile_token_calls(timing_classification);

ALTER TABLE x_profile_token_calls
  DROP CONSTRAINT IF EXISTS x_profile_token_calls_timing_classification_check;
ALTER TABLE x_profile_token_calls
  ADD CONSTRAINT x_profile_token_calls_timing_classification_check
  CHECK (timing_classification IS NULL OR timing_classification IN (
    'EARLY_DISCOVERY', 'BREAKOUT_CONFIRMATION', 'LATE_AMPLIFIER',
    'PEAK_ADJACENT', 'COORDINATED_PROMOTER'
  ));
