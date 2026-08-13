ALTER TABLE provider_usage_daily
  ADD COLUMN IF NOT EXISTS external_request_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cache_hit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS budget_blocked_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_failure_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_request_allowed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS open_position_request_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS entry_candidate_request_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS qualified_wallet_request_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS enrichment_request_count integer NOT NULL DEFAULT 0;

UPDATE provider_usage_daily
SET external_request_count = request_count
WHERE external_request_count = 0 AND request_count > 0;
