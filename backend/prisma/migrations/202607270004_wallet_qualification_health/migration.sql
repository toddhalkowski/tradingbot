ALTER TABLE tracked_wallets
  ADD COLUMN IF NOT EXISTS last_successful_poll_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_health_status text NOT NULL DEFAULT 'UNKNOWN';

CREATE INDEX IF NOT EXISTS tracked_wallets_last_successful_poll_idx
  ON tracked_wallets(last_successful_poll_at DESC);
