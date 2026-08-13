ALTER TABLE "x_profile_token_calls"
  ADD COLUMN "net_return_1h_percent" DECIMAL(12,4),
  ADD COLUMN "net_return_6h_percent" DECIMAL(12,4),
  ADD COLUMN "net_return_24h_percent" DECIMAL(12,4),
  ADD COLUMN "execution_cost_measurement_version" TEXT;

ALTER TABLE "x_profile_reputations"
  ADD COLUMN "average_net_return_24h" DECIMAL(12,4) NOT NULL DEFAULT 0;
