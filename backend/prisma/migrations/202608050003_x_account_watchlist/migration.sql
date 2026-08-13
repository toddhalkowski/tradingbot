ALTER TABLE x_profile_reputations
  ADD COLUMN IF NOT EXISTS username text,
  ADD COLUMN IF NOT EXISTS watchlist_group text,
  ADD COLUMN IF NOT EXISTS watchlist_reason text,
  ADD COLUMN IF NOT EXISTS watchlist_classified_at timestamptz,
  ADD COLUMN IF NOT EXISTS peak_adjacent_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rug_exposure_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coordinated_promotion_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS x_profile_reputations_watchlist_group_idx
  ON x_profile_reputations(watchlist_group);

ALTER TABLE x_profile_reputations
  DROP CONSTRAINT IF EXISTS x_profile_reputations_watchlist_group_check;
ALTER TABLE x_profile_reputations
  ADD CONSTRAINT x_profile_reputations_watchlist_group_check
  CHECK (watchlist_group IS NULL OR watchlist_group IN ('PROVEN', 'LEARNING', 'LATE_OR_RISKY'));
