CREATE TABLE IF NOT EXISTS x_exact_account_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text NOT NULL DEFAULT 'RUNNING', query text NOT NULL,
  account_count integer NOT NULL DEFAULT 0, posts_returned integer NOT NULL DEFAULT 0,
  new_posts integer NOT NULL DEFAULT 0, exact_calls integer NOT NULL DEFAULT 0,
  dex_matched integer NOT NULL DEFAULT 0, newest_post_id text,
  estimated_cost_usd numeric(12,4) NOT NULL DEFAULT 0, failure_reason text,
  started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS x_exact_account_scans_started_idx ON x_exact_account_scans(started_at DESC);
CREATE INDEX IF NOT EXISTS x_exact_account_scans_status_idx ON x_exact_account_scans(status, started_at DESC);
