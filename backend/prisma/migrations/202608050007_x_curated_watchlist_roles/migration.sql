ALTER TABLE "x_profile_reputations"
  ADD COLUMN "watchlist_role" TEXT,
  ADD COLUMN "watchlist_origin" TEXT;

CREATE INDEX "x_profile_reputations_watchlist_role_idx"
  ON "x_profile_reputations"("watchlist_role");

ALTER TABLE "x_profile_reputations"
  ADD CONSTRAINT "x_profile_reputations_watchlist_role_check"
  CHECK ("watchlist_role" IS NULL OR "watchlist_role" IN ('EXACT_MINT_CANDIDATE', 'NARRATIVE_CONFIRMATION', 'DISCOVERED_CHALLENGER'));

ALTER TABLE "x_profile_reputations"
  ADD CONSTRAINT "x_profile_reputations_watchlist_origin_check"
  CHECK ("watchlist_origin" IS NULL OR "watchlist_origin" IN ('HANDPICKED', 'DISCOVERED'));
