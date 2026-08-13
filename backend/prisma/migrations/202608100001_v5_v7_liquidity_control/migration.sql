-- Clean prospective V7 evidence. Historical V5 decisions and paper ledgers are
-- preserved and remain audit-only through their original schema identities.
ALTER TABLE v5_paper_decisions
  ADD COLUMN IF NOT EXISTS liquidity_evidence_schema_version text,
  ADD COLUMN IF NOT EXISTS liquidity_control_status text,
  ADD COLUMN IF NOT EXISTS liquidity_control_evidence_json jsonb;

CREATE INDEX IF NOT EXISTS v5_paper_decisions_v7_liquidity_idx
  ON v5_paper_decisions(decision_schema_version, liquidity_control_status, created_at);
