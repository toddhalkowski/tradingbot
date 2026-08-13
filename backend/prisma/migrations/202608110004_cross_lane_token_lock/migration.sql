-- A token-level position is one underlying risk even when several paper
-- strategies approve it simultaneously. The database is the final race-safe
-- boundary; application checks provide clearer rejections before this index.
CREATE UNIQUE INDEX IF NOT EXISTS paper_positions_one_open_token_all_lanes_idx
  ON paper_positions (lower(token_address))
  WHERE status IN ('OPEN', 'PARTIALLY_CLOSED');
