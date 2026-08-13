ALTER TABLE tracked_wallets
  ADD COLUMN IF NOT EXISTS last_poll_failed_at timestamptz;

ALTER TABLE tracked_wallets
  ALTER COLUMN provider_health_status SET DEFAULT 'UNTESTED';

UPDATE tracked_wallets
SET provider_health_status = CASE
  WHEN last_successful_poll_at IS NULL THEN 'UNTESTED'
  WHEN last_successful_poll_at >= now() - interval '24 hours' THEN 'HEALTHY'
  ELSE 'STALE'
END
WHERE provider_health_status = 'UNKNOWN';

CREATE INDEX IF NOT EXISTS tracked_wallets_provider_lifecycle_idx
  ON tracked_wallets(provider_health_status, last_successful_poll_at, last_poll_failed_at);
