ALTER TABLE "x_api_usage_months"
  ADD COLUMN "user_reads" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "x_curated_account_identities" (
  "id" UUID NOT NULL,
  "configured_username" TEXT NOT NULL,
  "stable_author_id" TEXT,
  "current_username" TEXT,
  "display_name" TEXT,
  "role" TEXT NOT NULL,
  "resolution_status" TEXT NOT NULL DEFAULT 'UNRESOLVED',
  "account_created_at" TIMESTAMP(3),
  "verified" BOOLEAN,
  "identity_verified" BOOLEAN,
  "verified_type" TEXT,
  "protected" BOOLEAN,
  "followers_count" INTEGER,
  "following_count" INTEGER,
  "tweet_count" INTEGER,
  "listed_count" INTEGER,
  "first_resolved_at" TIMESTAMP(3),
  "last_verified_at" TIMESTAMP(3),
  "mismatch_detected_at" TIMESTAMP(3),
  "resolution_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "x_curated_account_identities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "x_curated_account_identities_configured_username_key" ON "x_curated_account_identities"("configured_username");
CREATE UNIQUE INDEX "x_curated_account_identities_stable_author_id_key" ON "x_curated_account_identities"("stable_author_id");
CREATE INDEX "x_curated_account_identities_role_resolution_status_idx" ON "x_curated_account_identities"("role", "resolution_status");

ALTER TABLE "x_curated_account_identities"
  ADD CONSTRAINT "x_curated_account_identity_status_check"
  CHECK ("resolution_status" IN ('UNRESOLVED', 'VERIFIED', 'NOT_FOUND', 'ID_MISMATCH', 'LOOKUP_FAILED'));
