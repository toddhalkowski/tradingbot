-- Backfill auditable sell orders/fills for terminal legacy rows that were
-- mutated by the retired sell executor without touching token balances.
INSERT INTO paper_orders (
  paper_account_id, buy_signal_id, position_id, chain_id, token_address, pair_address,
  token_name, token_symbol, side, order_type, status, requested_size_usd,
  requested_token_amount, market_price_usd, simulated_fill_price_usd,
  simulated_slippage_bps, simulated_fee_usd, filled_size_usd, filled_token_amount,
  fill_ratio, execution_details_json, strategy_reason, created_at, filled_at, updated_at
)
SELECT
  p.paper_account_id, p.buy_signal_id, p.id, p.chain_id, p.token_address, p.pair_address,
  p.token_name, p.token_symbol, 'SELL', 'LEGACY_LEDGER_BACKFILL', 'FILLED',
  COALESCE(p.remaining_position_size_usd, p.notional_usd),
  COALESCE(p.remaining_token_amount, p.quantity),
  COALESCE(p.exit_price_usd, p.current_price_usd, p.entry_price_usd),
  COALESCE(p.exit_price_usd, p.current_price_usd, p.entry_price_usd),
  0, 0, COALESCE(p.remaining_position_size_usd, p.notional_usd),
  COALESCE(p.remaining_token_amount, p.quantity), 1,
  '{"historicalBackfill":true,"reason":"retired_legacy_sell_executor"}'::jsonb,
  'Historical audit backfill for retired legacy sell executor.',
  COALESCE(p.exit_ts, p.updated_at), COALESCE(p.exit_ts, p.updated_at), now()
FROM paper_positions p
WHERE p.paper_account_id IS NOT NULL
  AND p.status IN ('STOPPED', 'CLOSED')
  AND COALESCE(p.remaining_token_amount, 0) > 0
  AND NOT EXISTS (
    SELECT 1 FROM paper_orders o
    WHERE o.position_id = p.id AND o.side = 'SELL' AND o.status IN ('FILLED', 'PARTIALLY_FILLED')
  );

INSERT INTO paper_fills (
  paper_order_id, paper_position_id, side, fill_price_usd, fill_size_usd,
  fill_token_amount, fee_usd, slippage_bps, market_price_usd, market_snapshot_json,
  fill_ratio, execution_details_json, filled_at, created_at
)
SELECT
  o.id, o.position_id, 'SELL', o.simulated_fill_price_usd, o.filled_size_usd,
  o.filled_token_amount, 0, 0, o.market_price_usd,
  '{"historicalBackfill":true}'::jsonb, 1,
  '{"historicalBackfill":true,"reason":"retired_legacy_sell_executor"}'::jsonb,
  o.filled_at, o.filled_at
FROM paper_orders o
WHERE o.order_type = 'LEGACY_LEDGER_BACKFILL'
  AND NOT EXISTS (SELECT 1 FROM paper_fills f WHERE f.paper_order_id = o.id);

UPDATE paper_positions
SET status = 'OPEN', tp1_hit = false, updated_at = now()
WHERE status = 'PARTIAL'
  AND NOT EXISTS (
    SELECT 1 FROM paper_orders o
    WHERE o.position_id = paper_positions.id AND o.side = 'SELL' AND o.status IN ('FILLED', 'PARTIALLY_FILLED')
  );

UPDATE paper_positions
SET status = CASE WHEN status = 'STOPPED' THEN 'STOPPED_OUT' ELSE status END,
    remaining_token_amount = 0,
    remaining_position_size_usd = 0,
    closed_at = COALESCE(closed_at, exit_ts, updated_at),
    exit_ts = COALESCE(exit_ts, closed_at, updated_at),
    exit_reason = COALESCE(exit_reason, CASE WHEN status = 'STOPPED' THEN 'STOP_LOSS' ELSE 'LEGACY_CLOSE' END),
    updated_at = now()
WHERE paper_account_id IS NOT NULL
  AND status IN ('STOPPED', 'CLOSED')
  AND COALESCE(remaining_token_amount, 0) > 0;

CREATE OR REPLACE FUNCTION enforce_paper_position_sell_fill()
RETURNS trigger AS $$
BEGIN
  IF NEW.paper_account_id IS NOT NULL
     AND NEW.status IN ('CLOSED', 'STOPPED_OUT', 'TAKE_PROFIT_CLOSED', 'EMERGENCY_CLOSED', 'EXPIRED')
     AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    IF COALESCE(NEW.remaining_token_amount, 0) > 0.000001
       OR COALESCE(NEW.remaining_position_size_usd, 0) > 0.01 THEN
      RAISE EXCEPTION 'Terminal paper position must have zero remaining balance';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM paper_orders o
      JOIN paper_fills f ON f.paper_order_id = o.id
      WHERE o.position_id = NEW.id
        AND o.side = 'SELL'
        AND o.status IN ('FILLED', 'PARTIALLY_FILLED')
    ) THEN
      RAISE EXCEPTION 'Terminal paper position requires an auditable filled sell order';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS paper_position_sell_fill_guard ON paper_positions;
CREATE TRIGGER paper_position_sell_fill_guard
BEFORE UPDATE OF status ON paper_positions
FOR EACH ROW EXECUTE FUNCTION enforce_paper_position_sell_fill();
