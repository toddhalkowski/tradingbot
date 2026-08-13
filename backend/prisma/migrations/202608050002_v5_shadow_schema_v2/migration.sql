UPDATE strategy_config_versions
SET status = 'RETIRED',
    notes = concat_ws(' ', notes, 'Retired before prospective evidence: V5 v1 persistence and composite-exit semantics failed retrospective parity review.'),
    deactivated_at = now()
WHERE config_json->>'releaseKey' = 'adaptive-breakout-risk-v5-shadow-2026-08-05'
  AND NOT EXISTS (
    SELECT 1 FROM shadow_strategy_results result
    WHERE result.shadow_config_version_id = strategy_config_versions.id
  );
