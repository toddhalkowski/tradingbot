CREATE TABLE IF NOT EXISTS notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL DEFAULT 'TELEGRAM',
  event_type text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  message text NOT NULL,
  payload_json jsonb,
  status text NOT NULL DEFAULT 'PENDING',
  attempt_count integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  delivered_at timestamptz,
  telegram_message_id text,
  telegram_chat_id text,
  last_error text,
  paper_order_id uuid REFERENCES paper_orders(id) ON DELETE SET NULL,
  paper_fill_id uuid REFERENCES paper_fills(id) ON DELETE SET NULL,
  paper_position_id uuid REFERENCES paper_positions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notification_outbox_delivery_idx
  ON notification_outbox (status, available_at, created_at);
CREATE INDEX IF NOT EXISTS notification_outbox_position_idx
  ON notification_outbox (paper_position_id, created_at);
