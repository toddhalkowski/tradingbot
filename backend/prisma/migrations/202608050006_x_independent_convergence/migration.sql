ALTER TABLE "x_narrative_posts"
  ADD COLUMN "link_domains" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "link_fingerprints" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "link_safety_flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "x_token_convergence_observations" (
  "id" UUID NOT NULL,
  "token_address" TEXT NOT NULL,
  "window_started_at" TIMESTAMP(3) NOT NULL,
  "window_ended_at" TIMESTAMP(3) NOT NULL,
  "window_minutes" INTEGER NOT NULL,
  "mention_count" INTEGER NOT NULL DEFAULT 0,
  "unique_author_count" INTEGER NOT NULL DEFAULT 0,
  "independent_author_count" INTEGER NOT NULL DEFAULT 0,
  "excluded_reply_quote_count" INTEGER NOT NULL DEFAULT 0,
  "duplicate_text_penalty" DECIMAL(8,4) NOT NULL DEFAULT 0,
  "shared_link_penalty" DECIMAL(8,4) NOT NULL DEFAULT 0,
  "reputation_weighted_score" DECIMAL(10,4) NOT NULL DEFAULT 0,
  "convergence_score" DECIMAL(10,4) NOT NULL DEFAULT 0,
  "relative_to_breakout" TEXT NOT NULL DEFAULT 'UNKNOWN',
  "author_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "independent_author_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "post_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "repeated_link_domains" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "evidence_flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "evidence_mode" TEXT NOT NULL DEFAULT 'SHADOW_ONLY',
  "measurement_version" TEXT NOT NULL DEFAULT 'exact-mint-convergence-v1',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "x_token_convergence_observations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "x_convergence_token_window_key"
  ON "x_token_convergence_observations"("token_address", "window_ended_at");
CREATE INDEX "x_convergence_token_window_idx"
  ON "x_token_convergence_observations"("token_address", "window_ended_at");
CREATE INDEX "x_convergence_created_at_idx"
  ON "x_token_convergence_observations"("created_at");

ALTER TABLE "x_token_convergence_observations"
  ADD CONSTRAINT "x_token_convergence_relative_to_breakout_check"
  CHECK ("relative_to_breakout" IN ('BEFORE_BREAKOUT', 'AT_BREAKOUT', 'AFTER_BREAKOUT', 'UNKNOWN'));
ALTER TABLE "x_token_convergence_observations"
  ADD CONSTRAINT "x_token_convergence_evidence_mode_check"
  CHECK ("evidence_mode" = 'SHADOW_ONLY');
