CREATE TABLE IF NOT EXISTS buy_rejection_summaries (
  bucket_start timestamptz NOT NULL,
  rejection_reason text NOT NULL,
  setup_type text NOT NULL,
  recommendation text NOT NULL,
  evaluation_count integer NOT NULL DEFAULT 0,
  maximum_buy_score integer NOT NULL DEFAULT 0,
  latest_token_address text,
  latest_pair_address text,
  latest_context_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket_start, rejection_reason, setup_type, recommendation)
);
CREATE INDEX IF NOT EXISTS buy_rejection_summaries_last_seen_idx
  ON buy_rejection_summaries(last_seen_at DESC);

UPDATE buy_signals
SET paper_trade_status = 'PAPER_REJECTED', paper_processed_at = COALESCE(paper_processed_at, now())
WHERE status = 'rejected'
  AND paper_trade_status = 'AWAITING_PAPER_EVALUATION';
