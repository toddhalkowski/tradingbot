ALTER TABLE tracked_wallets
  ADD COLUMN IF NOT EXISTS rejection_reason text;

ALTER TABLE wallet_candidates
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS parser_confidence_avg integer;

ALTER TABLE wallet_ranking_runs
  ADD COLUMN IF NOT EXISTS qualified_wallets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rejected_wallets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS target_wallet_count integer NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS max_wallet_count integer NOT NULL DEFAULT 50;

UPDATE tracked_wallets
SET tracking_status = 'ACTIVE_TOP'
WHERE tracking_status = 'ACTIVE_TOP_150';

UPDATE wallet_ranking_snapshots
SET tracking_status = 'ACTIVE_TOP'
WHERE tracking_status = 'ACTIVE_TOP_150';
