ALTER TABLE candidate_pool_memberships
  DROP CONSTRAINT IF EXISTS candidate_pool_memberships_lane_check;

ALTER TABLE candidate_pool_memberships
  ADD CONSTRAINT candidate_pool_memberships_lane_check CHECK (
    primary_lane IN (
      'REGULAR', 'V3', 'V4_SHADOW', 'V5_WARMUP', 'V8_LOW_CAP_WARMUP',
      'X_EXACT_SHADOW', 'WALLET_MINT_SHADOW'
    )
  );
