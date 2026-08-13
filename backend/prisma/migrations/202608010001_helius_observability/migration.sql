ALTER TABLE provider_usage_daily
  ADD COLUMN IF NOT EXISTS estimated_credit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_reported_credit_count integer,
  ADD COLUMN IF NOT EXISTS method_usage_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS latency_total_ms bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS latency_sample_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS latency_max_ms integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_success_at timestamptz;
