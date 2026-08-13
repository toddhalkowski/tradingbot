ALTER TABLE provider_usage_daily
  ADD COLUMN IF NOT EXISTS rate_limit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS processing_failure_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_rate_limit_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_reported_cycle_credit_count integer,
  ADD COLUMN IF NOT EXISTS provider_reported_baseline_credit_count integer;
