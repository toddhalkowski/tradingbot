import { prisma } from "../../db/client.js";
import { V5_DECISION_SCHEMA_VERSION } from "./v5StrategyConstants.js";
import { V8_DECISION_SCHEMA_VERSION } from "./v8LowCapChallengerService.js";

export const rejectedOpportunityLearningService = {
  async finalizeMatured(limit = 100) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      WITH eligible AS (
        SELECT d.id, d.strategy_config_version_id, d.token_address, d.pair_address,
          d.decision_status, d.evaluation_json, d.created_at,
          entry.observed_at AS entry_at, entry.price_usd AS entry_price,
          entry.liquidity_usd AS entry_liquidity,
          one.price_usd AS price_1h, six.price_usd AS price_6h, six.liquidity_usd AS liquidity_6h,
          observed_range.max_price, observed_range.min_price,
          concat_ws(':', entry.sol_regime, entry.meme_market_regime, entry.token_regime) AS regime
        FROM v5_paper_decisions d
        JOIN LATERAL (SELECT * FROM candidate_market_snapshots s
          WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at - interval '5 minutes' AND d.created_at + interval '5 minutes'
          ORDER BY abs(extract(epoch FROM s.observed_at-d.created_at)) LIMIT 1) entry ON true
        LEFT JOIN LATERAL (SELECT price_usd FROM candidate_market_snapshots s
          WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at + interval '45 minutes' AND d.created_at + interval '75 minutes'
          ORDER BY abs(extract(epoch FROM s.observed_at-(d.created_at+interval '1 hour'))) LIMIT 1) one ON true
        LEFT JOIN LATERAL (SELECT price_usd, liquidity_usd FROM candidate_market_snapshots s
          WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at + interval '5.5 hours' AND d.created_at + interval '6.5 hours'
          ORDER BY abs(extract(epoch FROM s.observed_at-(d.created_at+interval '6 hours'))) LIMIT 1) six ON true
        LEFT JOIN LATERAL (SELECT max(price_usd) AS max_price,min(price_usd) AS min_price
          FROM candidate_market_snapshots s WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at AND d.created_at+interval '6 hours') observed_range ON true
        WHERE d.identity_complete=true
          AND d.decision_schema_version=${V5_DECISION_SCHEMA_VERSION}
          AND d.decision_status='REJECTED'
          AND COALESCE((d.evaluation_json #>> '{recentWindow,sampleCount}')::int,0) >= 4
          AND d.created_at <= now()-interval '1 hour'
          AND NOT EXISTS (SELECT 1 FROM learning_opportunity_outcomes o WHERE o.source_decision_id=d.id)
        ORDER BY d.created_at LIMIT ${limit}
      )
      INSERT INTO learning_opportunity_outcomes (
        source_decision_id,strategy_config_version_id,evidence_schema_version,token_address,pair_address,
        decision_status,rejection_rules_json,entry_observed_at,entry_price_usd,entry_liquidity_usd,
        return_1h_percent,return_6h_percent,max_gain_6h_percent,max_drawdown_6h_percent,
        exit_liquidity_sufficient,measurement_status,
        feature_completeness_percent,regime,missing_reasons_json,eligible_for_learning
      ) SELECT id,strategy_config_version_id,'rejected-finalist-v1',token_address,pair_address,
        decision_status,COALESCE(evaluation_json->'failed','[]'::jsonb),entry_at,entry_price,entry_liquidity,
        CASE WHEN entry_price>0 AND price_1h IS NOT NULL THEN (price_1h/entry_price-1)*100 END,
        CASE WHEN entry_price>0 AND price_6h IS NOT NULL THEN (price_6h/entry_price-1)*100 END,
        CASE WHEN entry_price>0 AND max_price IS NOT NULL THEN (max_price/entry_price-1)*100 END,
        CASE WHEN entry_price>0 AND min_price IS NOT NULL THEN (min_price/entry_price-1)*100 END,
        CASE WHEN liquidity_6h IS NOT NULL THEN liquidity_6h>=10000 END,
        CASE WHEN price_1h IS NOT NULL THEN 'PARTIAL' ELSE 'INSUFFICIENT_DATA' END,
        CASE WHEN price_1h IS NOT NULL THEN 75 ELSE 50 END,regime,
        CASE WHEN price_1h IS NULL THEN '["MISSING_1H_OBSERVATION"]'::jsonb ELSE '[]'::jsonb END,
        price_1h IS NOT NULL
      FROM eligible WHERE entry_price IS NOT NULL AND entry_price>0
      RETURNING id
    `;
    const v8Rows = await prisma.$queryRaw<Array<{ id: string }>>`
      WITH eligible AS (
        SELECT d.id,d.token_address,d.pair_address,d.decision_status,d.evaluation_json,d.created_at,
          entry.observed_at entry_at,entry.price_usd entry_price,entry.liquidity_usd entry_liquidity,
          one.price_usd price_1h,six.price_usd price_6h,six.liquidity_usd liquidity_6h,
          observed_range.max_price,observed_range.min_price
        FROM v8_paper_decisions d
        JOIN LATERAL (SELECT * FROM candidate_market_snapshots s
          WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at-interval '5 minutes' AND d.created_at+interval '5 minutes'
          ORDER BY abs(extract(epoch FROM s.observed_at-d.created_at)) LIMIT 1) entry ON true
        LEFT JOIN LATERAL (SELECT price_usd FROM candidate_market_snapshots s
          WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at+interval '45 minutes' AND d.created_at+interval '75 minutes'
          ORDER BY abs(extract(epoch FROM s.observed_at-(d.created_at+interval '1 hour'))) LIMIT 1) one ON true
        LEFT JOIN LATERAL (SELECT price_usd,liquidity_usd FROM candidate_market_snapshots s
          WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at+interval '5.5 hours' AND d.created_at+interval '6.5 hours'
          ORDER BY abs(extract(epoch FROM s.observed_at-(d.created_at+interval '6 hours'))) LIMIT 1) six ON true
        LEFT JOIN LATERAL (SELECT max(price_usd) max_price,min(price_usd) min_price
          FROM candidate_market_snapshots s WHERE lower(s.token_address)=lower(d.token_address)
            AND s.observed_at BETWEEN d.created_at AND d.created_at+interval '6 hours') observed_range ON true
        WHERE d.decision_schema_version=${V8_DECISION_SCHEMA_VERSION}
          AND d.decision_status IN ('REJECTED','WOULD_BUY')
          AND d.created_at<=now()-interval '1 hour'
          AND NOT EXISTS(SELECT 1 FROM v8_opportunity_outcomes o WHERE o.source_decision_id=d.id)
        ORDER BY d.created_at LIMIT ${limit}
      ) INSERT INTO v8_opportunity_outcomes(
        source_decision_id,token_address,pair_address,decision_status,launch_stage,rejection_rules_json,
        entry_observed_at,entry_price_usd,entry_liquidity_usd,return_1h_percent,return_6h_percent,
        max_gain_6h_percent,max_drawdown_6h_percent,exit_liquidity_sufficient,measurement_status,eligible_for_learning
      ) SELECT id,token_address,pair_address,decision_status,evaluation_json#>>'{evaluation,launchStage}',
        COALESCE(evaluation_json#>'{evaluation,failed}','[]'::jsonb),entry_at,entry_price,entry_liquidity,
        CASE WHEN entry_price>0 AND price_1h IS NOT NULL THEN (price_1h/entry_price-1)*100 END,
        CASE WHEN entry_price>0 AND price_6h IS NOT NULL THEN (price_6h/entry_price-1)*100 END,
        CASE WHEN entry_price>0 AND max_price IS NOT NULL THEN (max_price/entry_price-1)*100 END,
        CASE WHEN entry_price>0 AND min_price IS NOT NULL THEN (min_price/entry_price-1)*100 END,
        CASE WHEN liquidity_6h IS NOT NULL THEN liquidity_6h>=4000 END,
        CASE WHEN price_1h IS NOT NULL THEN 'PARTIAL' ELSE 'INSUFFICIENT_DATA' END,
        price_1h IS NOT NULL
      FROM eligible WHERE entry_price IS NOT NULL AND entry_price>0 RETURNING id
    `;
    return { finalized: rows.length, v8Finalized: v8Rows.length };
  }
};
