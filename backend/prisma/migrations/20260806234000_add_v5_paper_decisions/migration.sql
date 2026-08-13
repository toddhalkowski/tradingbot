CREATE TABLE IF NOT EXISTS "v5_paper_decisions" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "strategy_config_version_id" UUID NOT NULL REFERENCES "strategy_config_versions"("id") ON DELETE RESTRICT,
  "token_address" TEXT NOT NULL,
  "pair_address" TEXT NOT NULL,
  "decision_status" TEXT NOT NULL,
  "evaluation_json" JSONB NOT NULL,
  "buy_signal_id" UUID REFERENCES "buy_signals"("id") ON DELETE SET NULL,
  "paper_position_id" UUID REFERENCES "paper_positions"("id") ON DELETE SET NULL,
  "execution_status" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "v5_paper_decisions_strategy_created_idx"
  ON "v5_paper_decisions"("strategy_config_version_id", "created_at");
CREATE INDEX IF NOT EXISTS "v5_paper_decisions_token_created_idx"
  ON "v5_paper_decisions"("token_address", "created_at");
