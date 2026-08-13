ALTER TABLE tracked_wallets
  ADD COLUMN IF NOT EXISTS shadow_qualified_at timestamptz;

ALTER TABLE wallet_token_performance
  ADD COLUMN IF NOT EXISTS purchased_quantity numeric(38,12) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sold_quantity numeric(38,12) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transferred_in_quantity numeric(38,12) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transferred_out_quantity numeric(38,12) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS remaining_quantity numeric(38,12) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_fees_usd numeric(24,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_slippage_usd numeric(24,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS true_cost_basis_usd numeric(24,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_outcome boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS holding_minutes numeric(18,4),
  ADD COLUMN IF NOT EXISTS entry_context_json jsonb,
  ADD COLUMN IF NOT EXISTS completion_reason text;

CREATE TABLE IF NOT EXISTS wallet_token_classifications (
  token_mint text PRIMARY KEY,
  is_verified_meme boolean NOT NULL DEFAULT false,
  confidence integer NOT NULL DEFAULT 0,
  evidence_sources text[] NOT NULL DEFAULT ARRAY[]::text[],
  pair_address text,
  pair_created_at timestamptz,
  launch_platform text,
  token_name text,
  token_symbol text,
  first_verified_at timestamptz,
  last_verified_at timestamptz,
  evidence_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_token_classifications_verified_idx
  ON wallet_token_classifications(is_verified_meme, last_verified_at DESC);

UPDATE tracked_wallets SET tracking_status = 'LEARNING_POLL'
WHERE tracking_status = 'LEARNING_ACTIVE';
UPDATE tracked_wallets SET tracking_status = 'QUALIFIED_ACTIVE'
WHERE tracking_status IN ('ACTIVE_TOP', 'ACTIVE_TOP_150');
