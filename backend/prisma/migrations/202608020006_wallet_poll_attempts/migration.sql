CREATE TABLE IF NOT EXISTS wallet_poll_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES tracked_wallets(id) ON DELETE CASCADE,
  wallet_address text NOT NULL,
  provider text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'RUNNING',
  poll_attempted boolean NOT NULL DEFAULT true,
  poll_succeeded boolean NOT NULL DEFAULT false,
  helius_request_failed boolean NOT NULL DEFAULT false,
  no_new_signatures boolean NOT NULL DEFAULT false,
  signatures_retrieved integer NOT NULL DEFAULT 0,
  transactions_parsed integer NOT NULL DEFAULT 0,
  verified_swaps integer NOT NULL DEFAULT 0,
  last_processed_signature text,
  parser_confidence numeric(8,4),
  next_poll_due_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_poll_attempts_wallet_started_idx
  ON wallet_poll_attempts(wallet_id, started_at DESC);
CREATE INDEX IF NOT EXISTS wallet_poll_attempts_status_due_idx
  ON wallet_poll_attempts(status, next_poll_due_at);
