ALTER TABLE "x_profile_token_calls"
  ADD COLUMN "observed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "measurement_version" TEXT;

CREATE TABLE "x_profile_price_observations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "call_id" UUID NOT NULL,
  "observed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "price_usd" DECIMAL(24,12) NOT NULL,
  "liquidity_usd" DECIMAL(24,2),
  "source" TEXT NOT NULL DEFAULT 'DEXSCREENER',
  CONSTRAINT "x_profile_price_observations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "x_profile_price_observations_call_id_fkey"
    FOREIGN KEY ("call_id") REFERENCES "x_profile_token_calls"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "x_profile_price_observations_call_id_observed_at_idx"
  ON "x_profile_price_observations"("call_id", "observed_at");

-- Legacy horizon values were populated from delayed current quotes and must not
-- influence Bayesian reputation. Exact values are rebuilt from persisted prices.
UPDATE "x_profile_token_calls"
SET "observed_at" = "created_at",
    "return_1h_percent" = NULL,
    "return_6h_percent" = NULL,
    "return_24h_percent" = NULL,
    "final_outcome" = NULL,
    "evaluated_at" = NULL,
    "measurement_version" = NULL;

UPDATE "x_profile_reputations"
SET "measured_call_count" = 0,
    "winning_call_count" = 0,
    "losing_call_count" = 0,
    "accuracy_percent" = 0,
    "average_return_24h" = 0,
    "reputation_score" = 49,
    "updated_at" = CURRENT_TIMESTAMP;
