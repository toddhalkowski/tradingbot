ALTER TABLE "paper_positions" ADD COLUMN IF NOT EXISTS "strategy_lane" TEXT NOT NULL DEFAULT 'V3';
CREATE INDEX IF NOT EXISTS "paper_positions_strategy_lane_status_idx"
  ON "paper_positions"("strategy_lane", "status");
