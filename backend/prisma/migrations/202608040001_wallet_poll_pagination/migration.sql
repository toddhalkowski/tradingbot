ALTER TABLE tracked_wallets
  ADD COLUMN IF NOT EXISTS poll_continuation_before_signature text,
  ADD COLUMN IF NOT EXISTS poll_pending_newest_signature text;

ALTER TABLE wallet_poll_attempts
  ADD COLUMN IF NOT EXISTS pages_fetched integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pagination_truncated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cursor_advanced boolean NOT NULL DEFAULT false;
