CREATE TABLE IF NOT EXISTS "tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "chain_id" text NOT NULL,
  "token_address" text NOT NULL,
  "name" text NOT NULL,
  "symbol" text NOT NULL,
  "image_url" text,
  "website_url" text,
  "twitter_url" text,
  "telegram_url" text,
  "created_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "tokens_chain_id_token_address_key" ON "tokens" ("chain_id", "token_address");
CREATE INDEX IF NOT EXISTS "tokens_symbol_idx" ON "tokens" ("symbol");
CREATE INDEX IF NOT EXISTS "tokens_created_at_idx" ON "tokens" ("created_at");

CREATE TABLE IF NOT EXISTS "dex_pairs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "chain_id" text NOT NULL,
  "pair_address" text NOT NULL,
  "dex_id" text,
  "token_id" uuid NOT NULL REFERENCES "tokens"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "quote_token_symbol" text,
  "price_usd" numeric(24, 12),
  "price_native" text,
  "liquidity_usd" numeric(24, 2),
  "liquidity_base" numeric(30, 12),
  "liquidity_quote" numeric(30, 12),
  "fdv" numeric(24, 2),
  "market_cap" numeric(24, 2),
  "volume_5m" numeric(24, 2) DEFAULT 0,
  "volume_1h" numeric(24, 2) DEFAULT 0,
  "volume_6h" numeric(24, 2) DEFAULT 0,
  "volume_24h" numeric(24, 2) DEFAULT 0,
  "buys_5m" integer DEFAULT 0,
  "sells_5m" integer DEFAULT 0,
  "buys_1h" integer DEFAULT 0,
  "sells_1h" integer DEFAULT 0,
  "buys_24h" integer DEFAULT 0,
  "sells_24h" integer DEFAULT 0,
  "price_change_5m" numeric(12, 4) DEFAULT 0,
  "price_change_1h" numeric(12, 4) DEFAULT 0,
  "price_change_6h" numeric(12, 4) DEFAULT 0,
  "price_change_24h" numeric(12, 4) DEFAULT 0,
  "pair_created_at" timestamp(3),
  "dex_screener_url" text,
  "raw_payload_json" jsonb,
  "created_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "dex_pairs_chain_id_pair_address_key" ON "dex_pairs" ("chain_id", "pair_address");
CREATE INDEX IF NOT EXISTS "dex_pairs_token_id_idx" ON "dex_pairs" ("token_id");
CREATE INDEX IF NOT EXISTS "dex_pairs_created_at_idx" ON "dex_pairs" ("created_at");
CREATE INDEX IF NOT EXISTS "dex_pairs_updated_at_idx" ON "dex_pairs" ("updated_at");

CREATE TABLE IF NOT EXISTS "alerts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "token_id" uuid NOT NULL REFERENCES "tokens"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "pair_id" uuid NOT NULL REFERENCES "dex_pairs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "alert_type" text NOT NULL,
  "signal_score" integer NOT NULL,
  "recommendation" text NOT NULL,
  "message" text NOT NULL,
  "telegram_message_id" text,
  "telegram_chat_id" text,
  "sent_at" timestamp(3),
  "status" text NOT NULL DEFAULT 'pending',
  "error_message" text,
  "retry_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "alerts_created_at_idx" ON "alerts" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "alerts_token_id_alert_type_created_at_idx" ON "alerts" ("token_id", "alert_type", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "alerts_status_idx" ON "alerts" ("status");

CREATE TABLE IF NOT EXISTS "alert_metrics" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "alert_id" uuid UNIQUE REFERENCES "alerts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "token_address" text NOT NULL,
  "pair_address" text NOT NULL,
  "enrichment_ms" integer NOT NULL DEFAULT 0,
  "scoring_ms" integer NOT NULL DEFAULT 0,
  "telegram_ms" integer NOT NULL DEFAULT 0,
  "db_save_ms" integer NOT NULL DEFAULT 0,
  "total_to_telegram_ms" integer NOT NULL DEFAULT 0,
  "total_pipeline_ms" integer NOT NULL DEFAULT 0,
  "telegram_failed" boolean NOT NULL DEFAULT false,
  "retry_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "alert_metrics_created_at_idx" ON "alert_metrics" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "alert_metrics_total_to_telegram_ms_idx" ON "alert_metrics" ("total_to_telegram_ms");

CREATE TABLE IF NOT EXISTS "alert_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" text NOT NULL UNIQUE,
  "is_enabled" boolean NOT NULL DEFAULT true,
  "min_liquidity_usd" numeric(24, 2) NOT NULL DEFAULT 10000,
  "min_volume_5m_usd" numeric(24, 2) NOT NULL DEFAULT 1000,
  "min_volume_1h_usd" numeric(24, 2) NOT NULL DEFAULT 5000,
  "min_market_cap_usd" numeric(24, 2) NOT NULL DEFAULT 25000,
  "max_market_cap_usd" numeric(24, 2) NOT NULL DEFAULT 50000000,
  "min_5m_txns" integer NOT NULL DEFAULT 10,
  "min_buy_sell_ratio" numeric(8, 4) NOT NULL DEFAULT 0.6,
  "cooldown_minutes" integer NOT NULL DEFAULT 15,
  "created_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO "alert_rules" (
  "name",
  "is_enabled",
  "min_liquidity_usd",
  "min_volume_5m_usd",
  "min_volume_1h_usd",
  "min_market_cap_usd",
  "max_market_cap_usd",
  "min_5m_txns",
  "min_buy_sell_ratio",
  "cooldown_minutes"
) VALUES (
  'default-solana-meme-alert',
  true,
  10000,
  1000,
  5000,
  25000,
  50000000,
  10,
  0.6,
  15
) ON CONFLICT ("name") DO NOTHING;
