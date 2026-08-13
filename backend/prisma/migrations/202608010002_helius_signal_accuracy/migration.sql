CREATE TABLE IF NOT EXISTS helius_wallet_funding_cache (
  wallet_address text PRIMARY KEY,
  funder_address text,
  funder_name text,
  funder_type text,
  funded_at timestamptz,
  funding_signature text,
  status text NOT NULL,
  raw_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  observed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS token_onchain_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_address text NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  creator_address text,
  creator_method text,
  creator_confidence text NOT NULL,
  top_holder_percent numeric(12,4),
  top_10_percent numeric(12,4),
  top_holder_change numeric(12,4),
  top_10_change numeric(12,4),
  common_funder_clusters integer,
  connected_owner_count integer,
  signal_confidence text NOT NULL,
  missing_reasons_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  raw_json jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS token_onchain_observations_token_time_idx
  ON token_onchain_observations(lower(token_address), observed_at DESC);

CREATE TABLE IF NOT EXISTS helius_signal_validations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_address text NOT NULL,
  transaction_signature text,
  signal_type text NOT NULL,
  predicted_value_json jsonb NOT NULL,
  reference_source text NOT NULL,
  reference_value_json jsonb NOT NULL,
  is_match boolean,
  notes text,
  validated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS helius_signal_validations_type_time_idx
  ON helius_signal_validations(signal_type, validated_at DESC);
