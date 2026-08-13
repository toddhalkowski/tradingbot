CREATE TABLE IF NOT EXISTS paper_capital_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_account_id UUID NOT NULL REFERENCES paper_accounts(id) ON DELETE CASCADE,
  adjustment_type TEXT NOT NULL DEFAULT 'PAPER_CAPITAL_ADJUSTMENT',
  amount_usd NUMERIC(24, 2) NOT NULL CHECK (amount_usd > 0),
  reason TEXT NOT NULL,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS paper_capital_adjustments_account_created_idx
  ON paper_capital_adjustments(paper_account_id, created_at DESC);

