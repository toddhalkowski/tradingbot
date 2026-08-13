CREATE TABLE IF NOT EXISTS candidate_pool_memberships (
  token_address text PRIMARY KEY,
  state text NOT NULL DEFAULT 'WARMING_UP',
  primary_lane text NOT NULL DEFAULT 'REGULAR',
  source text NOT NULL DEFAULT 'LEGACY',
  source_metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  activated_at timestamptz NOT NULL DEFAULT now(),
  last_admitted_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  leave_reason text,
  snapshot_ready_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidate_pool_memberships_state_check CHECK (
    state IN ('WARMING_UP', 'ACTIVE_QUALIFIED', 'DEPRIORITIZED', 'ARCHIVED', 'TRADE_PROTECTED')
  ),
  CONSTRAINT candidate_pool_memberships_lane_check CHECK (
    primary_lane IN ('REGULAR', 'V3', 'V4_SHADOW', 'V5_WARMUP', 'X_EXACT_SHADOW', 'WALLET_MINT_SHADOW')
  )
);

CREATE INDEX IF NOT EXISTS candidate_pool_memberships_active_idx
  ON candidate_pool_memberships(state, updated_at DESC);
CREATE INDEX IF NOT EXISTS candidate_pool_memberships_lane_idx
  ON candidate_pool_memberships(primary_lane, state);

INSERT INTO candidate_pool_memberships(token_address, state, primary_lane, source)
SELECT token_address, 'WARMING_UP', 'REGULAR', 'LEGACY_BACKFILL'
FROM tokens
ON CONFLICT (token_address) DO NOTHING;

