ALTER TABLE buy_signals
  ALTER COLUMN paper_trade_status SET DEFAULT 'AWAITING_PAPER_EVALUATION';

UPDATE buy_signals SET paper_trade_status = 'AWAITING_PAPER_EVALUATION'
  WHERE paper_trade_status = 'NOT_PROCESSED';
UPDATE buy_signals SET paper_trade_status = 'PAPER_EXECUTION_IN_PROGRESS'
  WHERE paper_trade_status = 'QUEUED';
UPDATE buy_signals SET paper_trade_status = 'PAPER_EXECUTION_ERROR'
  WHERE paper_trade_status = 'ERROR';

ALTER TABLE paper_orders
  ALTER COLUMN status SET DEFAULT 'PENDING_EXECUTION';

UPDATE paper_orders SET status = 'PENDING_EXECUTION' WHERE status = 'PENDING';
