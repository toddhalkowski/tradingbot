ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS rank INTEGER;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS wallet_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS ranking_label TEXT NOT NULL DEFAULT 'CANDIDATE';
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS is_manually_pinned BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS is_blacklisted BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS active_subscription BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS last_ranked_at TIMESTAMPTZ;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS last_promoted_at TIMESTAMPTZ;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS last_demoted_at TIMESTAMPTZ;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS data_quality_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS meme_trade_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS profitable_trade_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS losing_trade_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS estimated_realized_pnl NUMERIC(24, 2);
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS estimated_unrealized_pnl NUMERIC(24, 2);
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS estimated_average_roi NUMERIC(12, 4);
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS estimated_win_rate NUMERIC(8, 4);
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS rug_exposure_ratio NUMERIC(8, 4);
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS stale_days INTEGER;
ALTER TABLE tracked_wallets ADD COLUMN IF NOT EXISTS parser_confidence_avg INTEGER;

UPDATE tracked_wallets
SET tracking_status = CASE
  WHEN is_active = true AND tracking_status IN ('pending', 'tracking') THEN 'CANDIDATE'
  WHEN is_active = false AND tracking_status IN ('pending', 'tracking') THEN 'PAUSED'
  ELSE tracking_status
END
WHERE tracking_status NOT IN ('ACTIVE_TOP_150', 'CANDIDATE', 'PAUSED', 'BLACKLISTED', 'MANUAL_PINNED');

CREATE INDEX IF NOT EXISTS tracked_wallets_wallet_score_idx ON tracked_wallets(wallet_score DESC);
CREATE INDEX IF NOT EXISTS tracked_wallets_rank_idx ON tracked_wallets(rank);
CREATE INDEX IF NOT EXISTS tracked_wallets_active_subscription_idx ON tracked_wallets(active_subscription);
CREATE INDEX IF NOT EXISTS tracked_wallets_is_manually_pinned_idx ON tracked_wallets(is_manually_pinned);
CREATE INDEX IF NOT EXISTS tracked_wallets_is_blacklisted_idx ON tracked_wallets(is_blacklisted);

CREATE TABLE IF NOT EXISTS wallet_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  address TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'manual',
  source_token_mint TEXT,
  source_pair_address TEXT,
  preliminary_score INTEGER NOT NULL DEFAULT 0,
  evaluation_status TEXT NOT NULL DEFAULT 'NEW',
  evaluation_error TEXT,
  evaluated_signature_count INTEGER NOT NULL DEFAULT 0,
  meme_trade_count INTEGER NOT NULL DEFAULT 0,
  last_evaluated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_candidates_preliminary_score_idx ON wallet_candidates(preliminary_score DESC);
CREATE INDEX IF NOT EXISTS wallet_candidates_evaluation_status_idx ON wallet_candidates(evaluation_status);

CREATE TABLE IF NOT EXISTS wallet_ranking_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID,
  address TEXT NOT NULL,
  rank INTEGER,
  wallet_score INTEGER NOT NULL,
  ranking_label TEXT NOT NULL,
  tracking_status TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_ranking_snapshots_created_at_idx ON wallet_ranking_snapshots(created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_ranking_snapshots_wallet_id_idx ON wallet_ranking_snapshots(wallet_id);
CREATE INDEX IF NOT EXISTS wallet_ranking_snapshots_rank_idx ON wallet_ranking_snapshots(rank);

CREATE TABLE IF NOT EXISTS wallet_ranking_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  evaluated_wallets INTEGER NOT NULL DEFAULT 0,
  promoted_wallets INTEGER NOT NULL DEFAULT 0,
  demoted_wallets INTEGER NOT NULL DEFAULT 0,
  active_wallet_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_ranking_runs_created_at_idx ON wallet_ranking_runs(created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_ranking_runs_status_idx ON wallet_ranking_runs(status);
