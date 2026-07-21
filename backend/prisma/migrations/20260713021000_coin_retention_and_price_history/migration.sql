-- Add focused retention metadata to coins.
ALTER TABLE "coins"
ADD COLUMN "is_tracked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_favorite" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_trending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_in_portfolio" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "purchased_by_tracked_wallet" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_spam" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "tracking_reasons" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "last_ingested_at" TIMESTAMP(3);

-- Historical prices are stored only for coins the app has a reason to track.
CREATE TABLE "price_history" (
    "id" UUID NOT NULL,
    "coin_id" UUID NOT NULL,
    "price" DECIMAL(24,12) NOT NULL,
    "liquidity" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "market_cap" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "volume_24h" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "coins_liquidity_idx" ON "coins"("liquidity");
CREATE INDEX "coins_is_tracked_idx" ON "coins"("is_tracked");
CREATE INDEX "coins_is_favorite_idx" ON "coins"("is_favorite");
CREATE INDEX "coins_is_trending_idx" ON "coins"("is_trending");
CREATE INDEX "coins_is_in_portfolio_idx" ON "coins"("is_in_portfolio");
CREATE INDEX "coins_purchased_by_tracked_wallet_idx" ON "coins"("purchased_by_tracked_wallet");
CREATE INDEX "coins_last_activity_at_idx" ON "coins"("last_activity_at");
CREATE INDEX "coins_last_ingested_at_idx" ON "coins"("last_ingested_at");

CREATE INDEX "price_history_coin_id_idx" ON "price_history"("coin_id");
CREATE INDEX "price_history_recorded_at_idx" ON "price_history"("recorded_at");
CREATE UNIQUE INDEX "price_history_coin_id_recorded_at_key" ON "price_history"("coin_id", "recorded_at");

ALTER TABLE "price_history"
ADD CONSTRAINT "price_history_coin_id_fkey"
FOREIGN KEY ("coin_id") REFERENCES "coins"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
