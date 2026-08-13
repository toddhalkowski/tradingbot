ALTER TABLE tracked_wallets
  ADD COLUMN IF NOT EXISTS learning_poll_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS learning_successful_poll_count integer NOT NULL DEFAULT 0;

UPDATE tracked_wallets
SET learning_poll_started_at = COALESCE(last_promoted_at, updated_at, now()),
    learning_successful_poll_count = CASE WHEN last_successful_poll_at IS NULL THEN 0 ELSE 1 END
WHERE tracking_status = 'LEARNING_POLL'
  AND learning_poll_started_at IS NULL;

CREATE INDEX IF NOT EXISTS tracked_wallets_learning_tenure_idx
  ON tracked_wallets(tracking_status, learning_poll_started_at, learning_successful_poll_count);
