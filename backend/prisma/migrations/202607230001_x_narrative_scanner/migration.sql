CREATE TABLE "x_api_usage_months" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "month" TEXT NOT NULL,
  "post_reads" INTEGER NOT NULL DEFAULT 0,
  "count_requests" INTEGER NOT NULL DEFAULT 0,
  "estimated_cost_usd" DECIMAL(12,4) NOT NULL DEFAULT 0,
  "scan_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "x_api_usage_months_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "x_api_usage_months_month_key" ON "x_api_usage_months"("month");

CREATE TABLE "x_narrative_scans" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "query" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'RUNNING',
  "post_count" INTEGER NOT NULL DEFAULT 0,
  "narrative_count" INTEGER NOT NULL DEFAULT 0,
  "candidate_count" INTEGER NOT NULL DEFAULT 0,
  "estimated_cost_usd" DECIMAL(12,4) NOT NULL DEFAULT 0,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished_at" TIMESTAMP(3),
  "notes" TEXT,
  CONSTRAINT "x_narrative_scans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "x_narrative_scans_started_at_idx" ON "x_narrative_scans"("started_at");
CREATE INDEX "x_narrative_scans_status_idx" ON "x_narrative_scans"("status");

CREATE TABLE "x_narrative_posts" (
  "post_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "post_created_at" TIMESTAMP(3) NOT NULL,
  "like_count" INTEGER NOT NULL DEFAULT 0,
  "reply_count" INTEGER NOT NULL DEFAULT 0,
  "repost_count" INTEGER NOT NULL DEFAULT 0,
  "quote_count" INTEGER NOT NULL DEFAULT 0,
  "cashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "token_addresses" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "narrative_labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "discovered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "x_narrative_posts_pkey" PRIMARY KEY ("post_id")
);
CREATE INDEX "x_narrative_posts_author_id_idx" ON "x_narrative_posts"("author_id");
CREATE INDEX "x_narrative_posts_post_created_at_idx" ON "x_narrative_posts"("post_created_at");

CREATE TABLE "x_narrative_snapshots" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "scan_id" UUID NOT NULL,
  "narrative_key" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "mention_count" INTEGER NOT NULL DEFAULT 0,
  "unique_author_count" INTEGER NOT NULL DEFAULT 0,
  "engagement_count" INTEGER NOT NULL DEFAULT 0,
  "recent_post_count" INTEGER,
  "score" INTEGER NOT NULL DEFAULT 0,
  "cashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "token_addresses" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "candidate_data_json" JSONB NOT NULL,
  "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "scam_flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "x_narrative_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "x_narrative_snapshots_scan_id_narrative_key_key" ON "x_narrative_snapshots"("scan_id", "narrative_key");
CREATE INDEX "x_narrative_snapshots_score_idx" ON "x_narrative_snapshots"("score");
CREATE INDEX "x_narrative_snapshots_created_at_idx" ON "x_narrative_snapshots"("created_at");
ALTER TABLE "x_narrative_snapshots" ADD CONSTRAINT "x_narrative_snapshots_scan_id_fkey" FOREIGN KEY ("scan_id") REFERENCES "x_narrative_scans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "x_profile_token_calls" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "post_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "token_address" TEXT NOT NULL,
  "token_symbol" TEXT,
  "mentioned_at" TIMESTAMP(3) NOT NULL,
  "entry_price_usd" DECIMAL(24,12),
  "entry_liquidity_usd" DECIMAL(24,2),
  "return_1h_percent" DECIMAL(12,4),
  "return_6h_percent" DECIMAL(12,4),
  "return_24h_percent" DECIMAL(12,4),
  "final_outcome" TEXT,
  "evaluated_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "x_profile_token_calls_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "x_profile_token_calls_post_id_token_address_key" ON "x_profile_token_calls"("post_id", "token_address");
CREATE INDEX "x_profile_token_calls_author_id_idx" ON "x_profile_token_calls"("author_id");
CREATE INDEX "x_profile_token_calls_mentioned_at_idx" ON "x_profile_token_calls"("mentioned_at");
CREATE INDEX "x_profile_token_calls_evaluated_at_idx" ON "x_profile_token_calls"("evaluated_at");
ALTER TABLE "x_profile_token_calls" ADD CONSTRAINT "x_profile_token_calls_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "x_narrative_posts"("post_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "x_profile_reputations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "author_id" TEXT NOT NULL,
  "observed_post_count" INTEGER NOT NULL DEFAULT 0,
  "measured_call_count" INTEGER NOT NULL DEFAULT 0,
  "winning_call_count" INTEGER NOT NULL DEFAULT 0,
  "losing_call_count" INTEGER NOT NULL DEFAULT 0,
  "accuracy_percent" DECIMAL(8,4) NOT NULL DEFAULT 0,
  "average_return_24h" DECIMAL(12,4) NOT NULL DEFAULT 0,
  "reputation_score" INTEGER NOT NULL DEFAULT 0,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "x_profile_reputations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "x_profile_reputations_author_id_key" ON "x_profile_reputations"("author_id");
CREATE INDEX "x_profile_reputations_reputation_score_idx" ON "x_profile_reputations"("reputation_score");
CREATE INDEX "x_profile_reputations_measured_call_count_idx" ON "x_profile_reputations"("measured_call_count");
