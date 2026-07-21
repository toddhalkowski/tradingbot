-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TradeType" AS ENUM ('BUY', 'SELL');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('SMART_WALLET_BUY', 'SMART_WALLET_SELL', 'AI_RECOMMENDATION', 'WHALE_TRANSACTION', 'PORTFOLIO_ALERT', 'RISK_ALERT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "Recommendation" AS ENUM ('STRONG_BUY', 'BUY', 'HOLD', 'WATCH', 'AVOID', 'SELL');

-- CreateTable
CREATE TABLE "coins" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "contract_address" TEXT NOT NULL,
    "chain_id" TEXT,
    "dex_id" TEXT,
    "pair_address" TEXT,
    "dex_url" TEXT,
    "data_source" TEXT NOT NULL DEFAULT 'mock',
    "price_native" TEXT,
    "price" DECIMAL(24,12) NOT NULL DEFAULT 0,
    "market_cap" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "liquidity" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "volume_24h" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "change_24h" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "holder_count" INTEGER NOT NULL DEFAULT 0,
    "smart_wallet_count" INTEGER NOT NULL DEFAULT 0,
    "risk_level" TEXT NOT NULL DEFAULT 'Medium',
    "boosts" INTEGER NOT NULL DEFAULT 0,
    "pair_created_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallets" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "win_rate" DECIMAL(8,4) NOT NULL DEFAULT 0,
    "average_roi" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "total_trades" INTEGER NOT NULL DEFAULT 0,
    "current_holdings" INTEGER NOT NULL DEFAULT 0,
    "last_trade_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'Tracking',
    "confidence_score" DECIMAL(8,4) NOT NULL DEFAULT 0,
    "risk_score" DECIMAL(8,4) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trades" (
    "id" UUID NOT NULL,
    "wallet_id" UUID NOT NULL,
    "coin_id" UUID NOT NULL,
    "type" "TradeType" NOT NULL,
    "amount" DECIMAL(30,12) NOT NULL,
    "price" DECIMAL(24,12) NOT NULL,
    "value_usd" DECIMAL(24,2) NOT NULL,
    "tx_hash" TEXT,
    "executed_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portfolio" (
    "id" UUID NOT NULL,
    "coin_id" UUID NOT NULL,
    "amount" DECIMAL(30,12) NOT NULL,
    "average_buy_price" DECIMAL(24,12) NOT NULL,
    "current_price" DECIMAL(24,12) NOT NULL,
    "realized_pnl" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "unrealized_pnl" DECIMAL(24,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portfolio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "related_wallet_id" UUID,
    "related_coin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_decisions" (
    "id" UUID NOT NULL,
    "coin_id" UUID NOT NULL,
    "wallet_id" UUID,
    "recommendation" "Recommendation" NOT NULL,
    "confidence_score" DECIMAL(8,4) NOT NULL,
    "liquidity_score" DECIMAL(8,4) NOT NULL,
    "wallet_activity_score" DECIMAL(8,4) NOT NULL,
    "volume_score" DECIMAL(8,4) NOT NULL,
    "holder_growth_score" DECIMAL(8,4) NOT NULL,
    "risk_level" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "notifications_enabled" BOOLEAN NOT NULL DEFAULT true,
    "risk_level" TEXT NOT NULL DEFAULT 'Medium',
    "max_position_size" DECIMAL(24,2) NOT NULL DEFAULT 500,
    "auto_trading_enabled" BOOLEAN NOT NULL DEFAULT false,
    "paper_trading_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coins_contract_address_key" ON "coins"("contract_address");

-- CreateIndex
CREATE UNIQUE INDEX "coins_pair_address_key" ON "coins"("pair_address");

-- CreateIndex
CREATE INDEX "coins_symbol_idx" ON "coins"("symbol");

-- CreateIndex
CREATE INDEX "coins_chain_id_idx" ON "coins"("chain_id");

-- CreateIndex
CREATE INDEX "coins_market_cap_idx" ON "coins"("market_cap");

-- CreateIndex
CREATE INDEX "coins_volume_24h_idx" ON "coins"("volume_24h");

-- CreateIndex
CREATE INDEX "coins_risk_level_idx" ON "coins"("risk_level");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_address_key" ON "wallets"("address");

-- CreateIndex
CREATE INDEX "wallets_status_idx" ON "wallets"("status");

-- CreateIndex
CREATE INDEX "wallets_confidence_score_idx" ON "wallets"("confidence_score");

-- CreateIndex
CREATE INDEX "wallets_last_trade_at_idx" ON "wallets"("last_trade_at");

-- CreateIndex
CREATE UNIQUE INDEX "trades_tx_hash_key" ON "trades"("tx_hash");

-- CreateIndex
CREATE INDEX "trades_wallet_id_idx" ON "trades"("wallet_id");

-- CreateIndex
CREATE INDEX "trades_coin_id_idx" ON "trades"("coin_id");

-- CreateIndex
CREATE INDEX "trades_type_idx" ON "trades"("type");

-- CreateIndex
CREATE INDEX "trades_executed_at_idx" ON "trades"("executed_at");

-- CreateIndex
CREATE INDEX "portfolio_coin_id_idx" ON "portfolio"("coin_id");

-- CreateIndex
CREATE INDEX "portfolio_unrealized_pnl_idx" ON "portfolio"("unrealized_pnl");

-- CreateIndex
CREATE INDEX "notifications_is_read_idx" ON "notifications"("is_read");

-- CreateIndex
CREATE INDEX "notifications_type_idx" ON "notifications"("type");

-- CreateIndex
CREATE INDEX "notifications_related_wallet_id_idx" ON "notifications"("related_wallet_id");

-- CreateIndex
CREATE INDEX "notifications_related_coin_id_idx" ON "notifications"("related_coin_id");

-- CreateIndex
CREATE INDEX "notifications_created_at_idx" ON "notifications"("created_at");

-- CreateIndex
CREATE INDEX "ai_decisions_coin_id_idx" ON "ai_decisions"("coin_id");

-- CreateIndex
CREATE INDEX "ai_decisions_wallet_id_idx" ON "ai_decisions"("wallet_id");

-- CreateIndex
CREATE INDEX "ai_decisions_recommendation_idx" ON "ai_decisions"("recommendation");

-- CreateIndex
CREATE INDEX "ai_decisions_confidence_score_idx" ON "ai_decisions"("confidence_score");

-- CreateIndex
CREATE INDEX "ai_decisions_created_at_idx" ON "ai_decisions"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "settings_user_id_key" ON "settings"("user_id");

-- CreateIndex
CREATE INDEX "settings_risk_level_idx" ON "settings"("risk_level");

-- AddForeignKey
ALTER TABLE "trades" ADD CONSTRAINT "trades_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trades" ADD CONSTRAINT "trades_coin_id_fkey" FOREIGN KEY ("coin_id") REFERENCES "coins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio" ADD CONSTRAINT "portfolio_coin_id_fkey" FOREIGN KEY ("coin_id") REFERENCES "coins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_related_wallet_id_fkey" FOREIGN KEY ("related_wallet_id") REFERENCES "wallets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_related_coin_id_fkey" FOREIGN KEY ("related_coin_id") REFERENCES "coins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_decisions" ADD CONSTRAINT "ai_decisions_coin_id_fkey" FOREIGN KEY ("coin_id") REFERENCES "coins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_decisions" ADD CONSTRAINT "ai_decisions_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

