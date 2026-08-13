DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'wallet_tracking_metrics' AND column_name = 'quicknode_fetch_ms')
    AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'wallet_tracking_metrics' AND column_name = 'rpc_fetch_ms') THEN
    ALTER TABLE wallet_tracking_metrics RENAME COLUMN quicknode_fetch_ms TO rpc_fetch_ms;
  END IF;
END $$;
