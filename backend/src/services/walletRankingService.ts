import { prisma } from "../db/client.js";
import { trackedWalletRepository, mapTrackedWallet, type TrackedWalletRecord } from "../db/repositories/trackedWalletRepository.js";
import { walletScoreCalculator } from "./walletScoreCalculator.js";
import { walletEligibilityService } from "./walletEligibilityService.js";
import { env } from "../config/env.js";
import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";

type WalletEventStats = {
  memeTradeCount: number;
  profitableTradeCount: number;
  losingTradeCount: number;
  averageTradeValueUsd: { toString(): string } | number | null;
  averageParserConfidence: number | null;
  latestEventAt: Date | null;
  estimatedRealizedPnl: { toString(): string } | number | null;
  estimatedAverageRoi: { toString(): string } | number | null;
  rugExposureRatio: { toString(): string } | number | null;
  measuredTokenOutcomes: number;
  verifiedMemeTrades: number;
  verifiedMemeTrades7d: number;
  memeTradeShare: number;
  activeDays7d: number;
  lastMemeEventAt: Date | null;
  distinctOutcomeTokens: number;
  profitFactor: number | null;
  topTokenProfitShare: number | null;
  topTokenTradeShare: number | null;
  medianHoldMinutes: number | null;
  closedWithin24hRate: number | null;
  extremePumpEntryRatio: number | null;
  lateEntryRatio: number | null;
  lateExitRatio: number | null;
};

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

async function persistTokenClassifications(walletId: string) {
  await prisma.$executeRaw`
    INSERT INTO wallet_token_classifications (
      token_mint, is_verified_meme, confidence, evidence_sources, pair_address,
      pair_created_at, launch_platform, token_name, token_symbol,
      first_verified_at, last_verified_at, evidence_json, updated_at
    )
    SELECT DISTINCT ON (e.token_mint)
      e.token_mint,
      (COALESCE(e.market_cap, dp.market_cap, dp.fdv, 0) BETWEEN ${env.minMarketCapUsd} AND ${env.absoluteMaxMarketCapUsd}
        AND COALESCE(e.liquidity_usd, dp.liquidity_usd, 0) >= ${env.minLiquidityUsd}
        AND (dp.id IS NOT NULL OR cms.token_address IS NOT NULL OR xn.token_address IS NOT NULL)),
      CASE WHEN dp.id IS NOT NULL AND cms.token_address IS NOT NULL THEN 95
        WHEN dp.id IS NOT NULL THEN 88 WHEN cms.token_address IS NOT NULL THEN 85 ELSE 75 END,
      ARRAY_REMOVE(ARRAY[
        CASE WHEN dp.id IS NOT NULL THEN 'DEX_PAIR' END,
        CASE WHEN cms.token_address IS NOT NULL THEN 'CANDIDATE_HISTORY' END,
        CASE WHEN xn.token_address IS NOT NULL THEN 'EXACT_X_TOKEN' END,
        CASE WHEN t.id IS NOT NULL THEN 'TOKEN_METADATA' END,
        CASE WHEN lower(COALESCE(dp.dex_id, '')) = ANY(ARRAY['pumpfun','pump.fun','raydium','meteora','moonshot']) THEN 'VERIFIED_LAUNCH_OR_MEME_DEX' END
      ], NULL),
      COALESCE(e.pair_address, dp.pair_address), dp.pair_created_at, dp.dex_id,
      COALESCE(e.token_name, t.name), COALESCE(e.token_symbol, t.symbol),
      now(), now(),
      jsonb_build_object('marketCapUsd', COALESCE(e.market_cap, dp.market_cap, dp.fdv),
        'liquidityUsd', COALESCE(e.liquidity_usd, dp.liquidity_usd),
        'candidateObservedAt', cms.observed_at), now()
    FROM wallet_events e
    LEFT JOIN tokens t ON lower(t.token_address) = lower(e.token_mint) AND t.chain_id = 'solana'
    LEFT JOIN LATERAL (
      SELECT * FROM dex_pairs d WHERE d.token_id = t.id ORDER BY d.updated_at DESC LIMIT 1
    ) dp ON true
    LEFT JOIN LATERAL (
      SELECT token_address, observed_at FROM candidate_market_snapshots c
      WHERE lower(c.token_address) = lower(e.token_mint) ORDER BY observed_at DESC LIMIT 1
    ) cms ON true
    LEFT JOIN LATERAL (
      SELECT address AS token_address FROM (
        SELECT unnest(token_addresses) AS address FROM x_narrative_snapshots
        WHERE category = 'token' AND unique_author_count >= 2 AND cardinality(scam_flags) = 0
      ) q WHERE lower(q.address) = lower(e.token_mint) LIMIT 1
    ) xn ON true
    WHERE e.wallet_id = ${walletId}::uuid AND e.token_mint IS NOT NULL
    ORDER BY e.token_mint, COALESCE(e.event_time, e.created_at) DESC
    ON CONFLICT (token_mint) DO UPDATE SET
      is_verified_meme = wallet_token_classifications.is_verified_meme OR EXCLUDED.is_verified_meme,
      confidence = GREATEST(wallet_token_classifications.confidence, EXCLUDED.confidence),
      evidence_sources = ARRAY(SELECT DISTINCT unnest(wallet_token_classifications.evidence_sources || EXCLUDED.evidence_sources)),
      pair_address = COALESCE(EXCLUDED.pair_address, wallet_token_classifications.pair_address),
      pair_created_at = COALESCE(EXCLUDED.pair_created_at, wallet_token_classifications.pair_created_at),
      launch_platform = COALESCE(EXCLUDED.launch_platform, wallet_token_classifications.launch_platform),
      token_name = COALESCE(EXCLUDED.token_name, wallet_token_classifications.token_name),
      token_symbol = COALESCE(EXCLUDED.token_symbol, wallet_token_classifications.token_symbol),
      first_verified_at = COALESCE(wallet_token_classifications.first_verified_at, EXCLUDED.first_verified_at),
      last_verified_at = CASE WHEN EXCLUDED.is_verified_meme THEN now() ELSE wallet_token_classifications.last_verified_at END,
      evidence_json = wallet_token_classifications.evidence_json || EXCLUDED.evidence_json,
      updated_at = now()
  `;
}

async function loadWalletStats(walletId: string) {
  const rows = await prisma.$queryRaw<WalletEventStats[]>`
    WITH classified_events AS (
      SELECT e.*,
        (e.token_mint IS NOT NULL
          AND COALESCE(e.market_cap, 0) BETWEEN ${env.minMarketCapUsd} AND ${env.absoluteMaxMarketCapUsd}
          AND COALESCE(e.liquidity_usd, 0) >= ${env.minLiquidityUsd}
          AND (
            EXISTS (SELECT 1 FROM wallet_token_classifications wtc WHERE lower(wtc.token_mint) = lower(e.token_mint) AND wtc.is_verified_meme)
            OR
            EXISTS (SELECT 1 FROM candidate_market_snapshots cms WHERE lower(cms.token_address) = lower(e.token_mint))
            OR EXISTS (
              SELECT 1 FROM x_narrative_snapshots xn
              WHERE xn.category = 'token' AND e.token_mint = ANY(xn.token_addresses)
                AND xn.unique_author_count >= 2 AND cardinality(xn.scam_flags) = 0
            )
          )) AS verified_meme,
        COALESCE((e.event_time - p.pair_created_at) > interval '24 hours', false)
          OR COALESCE(e.market_cap, 0) > ${env.maxBuyMarketCapUsd} AS late_entry,
        COALESCE((s.snapshot_json ->> 'priceChange5m')::numeric, 0) > 80 AS extreme_pump_entry
      FROM wallet_events e
      LEFT JOIN tokens t ON lower(t.token_address) = lower(e.token_mint)
      LEFT JOIN LATERAL (
        SELECT pair_created_at FROM dex_pairs WHERE token_id = t.id
        ORDER BY updated_at DESC LIMIT 1
      ) p ON true
      LEFT JOIN LATERAL (
        SELECT snapshot_json FROM candidate_market_snapshots
        WHERE lower(token_address) = lower(e.token_mint)
          AND observed_at BETWEEN COALESCE(e.event_time, e.created_at) - interval '10 minutes'
            AND COALESCE(e.event_time, e.created_at) + interval '10 minutes'
        ORDER BY ABS(EXTRACT(EPOCH FROM (observed_at - COALESCE(e.event_time, e.created_at)))) LIMIT 1
      ) s ON true
      WHERE e.wallet_id = ${walletId}::uuid
    ), token_flows AS (
      SELECT token_mint,
        SUM(CASE WHEN event_type = 'BUY' THEN COALESCE(value_usd, 0) * 1.01 ELSE 0 END) AS buy_cost,
        SUM(CASE WHEN event_type = 'SELL' THEN COALESCE(value_usd, 0) * 0.99 ELSE 0 END) AS sell_proceeds,
        SUM(CASE WHEN event_type = 'BUY' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS buy_quantity,
        SUM(CASE WHEN event_type = 'SELL' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS sell_quantity,
        SUM(CASE WHEN event_type = 'TOKEN_RECEIVE' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS received_quantity,
        SUM(CASE WHEN event_type = 'TOKEN_SEND' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS sent_quantity,
        COUNT(*) FILTER (WHERE event_type = 'BUY') AS buys,
        COUNT(*) FILTER (WHERE event_type = 'SELL') AS sells
        ,MIN(COALESCE(event_time, created_at)) FILTER (WHERE event_type = 'BUY') AS first_buy_at
        ,MAX(COALESCE(event_time, created_at)) FILTER (WHERE event_type = 'SELL') AS last_sell_at
        ,COUNT(*) AS token_trade_count
      FROM classified_events
      WHERE token_mint IS NOT NULL AND verified_meme
      GROUP BY token_mint
    ), outcomes AS (
      SELECT token_mint,
        sell_proceeds - buy_cost * LEAST(1, sell_quantity / NULLIF(buy_quantity,0)) AS net_pnl, token_trade_count,
        CASE WHEN buy_cost > 0 THEN 100 * (sell_proceeds - buy_cost * LEAST(1, sell_quantity / NULLIF(buy_quantity,0))) /
          NULLIF(buy_cost * LEAST(1, sell_quantity / NULLIF(buy_quantity,0)),0) END AS roi,
        EXTRACT(EPOCH FROM (last_sell_at - first_buy_at)) / 60.0 AS hold_minutes
      FROM token_flows
      WHERE buys > 0 AND sells > 0 AND buy_quantity > 0
        AND sell_quantity >= buy_quantity * 0.9
        AND GREATEST(0,buy_quantity + received_quantity - sell_quantity - sent_quantity) <=
          (buy_quantity + received_quantity) * 0.1
    ), event_stats AS (
      SELECT COUNT(*) FILTER (WHERE event_type IN ('BUY', 'SELL', 'SWAP'))::int AS meme_trades,
        COUNT(*) FILTER (WHERE event_type IN ('BUY', 'SELL', 'SWAP') AND verified_meme)::int AS verified_meme_trades,
        COUNT(*) FILTER (WHERE event_type IN ('BUY', 'SELL', 'SWAP') AND verified_meme
          AND COALESCE(event_time, created_at) >= now() - interval '7 days')::int AS verified_meme_trades_7d,
        COUNT(DISTINCT date(COALESCE(event_time, created_at))) FILTER (WHERE verified_meme
          AND COALESCE(event_time, created_at) >= now() - interval '7 days')::int AS active_days_7d,
        MAX(COALESCE(event_time, created_at)) FILTER (WHERE verified_meme) AS last_meme_event,
        AVG(value_usd) FILTER (WHERE value_usd IS NOT NULL) AS average_value,
        AVG(parser_confidence)::int AS parser_confidence,
        MAX(COALESCE(event_time, created_at)) AS latest_event,
        COUNT(*) FILTER (WHERE event_type = 'BUY' AND verified_meme AND COALESCE(liquidity_usd, 0) < ${env.minLiquidityUsd})::float /
          NULLIF(COUNT(*) FILTER (WHERE event_type = 'BUY' AND verified_meme), 0) AS rug_ratio,
        COUNT(*) FILTER (WHERE event_type = 'BUY' AND verified_meme AND extreme_pump_entry)::float /
          NULLIF(COUNT(*) FILTER (WHERE event_type = 'BUY' AND verified_meme), 0) AS extreme_pump_ratio,
        COUNT(*) FILTER (WHERE event_type = 'BUY' AND verified_meme AND late_entry)::float /
          NULLIF(COUNT(*) FILTER (WHERE event_type = 'BUY' AND verified_meme), 0) AS late_entry_ratio,
        COUNT(*) FILTER (WHERE event_type = 'SELL' AND verified_meme AND COALESCE(liquidity_usd, 0) < ${env.minLiquidityUsd})::float /
          NULLIF(COUNT(*) FILTER (WHERE event_type = 'SELL' AND verified_meme), 0) AS late_exit_ratio
      FROM classified_events
    )
    SELECT e.meme_trades AS "memeTradeCount",
      COUNT(*) FILTER (WHERE o.net_pnl > 0)::int AS "profitableTradeCount",
      COUNT(*) FILTER (WHERE o.net_pnl <= 0)::int AS "losingTradeCount",
      e.average_value AS "averageTradeValueUsd", e.parser_confidence AS "averageParserConfidence",
      e.latest_event AS "latestEventAt", COALESCE(SUM(o.net_pnl), 0) AS "estimatedRealizedPnl",
      AVG(o.roi) AS "estimatedAverageRoi", COALESCE(e.rug_ratio, 0) AS "rugExposureRatio",
      COUNT(o.net_pnl)::int AS "measuredTokenOutcomes",
      e.verified_meme_trades AS "verifiedMemeTrades", e.verified_meme_trades_7d AS "verifiedMemeTrades7d",
      e.verified_meme_trades::float / NULLIF(e.meme_trades, 0) AS "memeTradeShare",
      e.active_days_7d AS "activeDays7d", e.last_meme_event AS "lastMemeEventAt",
      COUNT(DISTINCT o.token_mint)::int AS "distinctOutcomeTokens",
      SUM(o.net_pnl) FILTER (WHERE o.net_pnl > 0) / NULLIF(ABS(SUM(o.net_pnl) FILTER (WHERE o.net_pnl < 0)), 0) AS "profitFactor",
      MAX(o.net_pnl) FILTER (WHERE o.net_pnl > 0) / NULLIF(SUM(o.net_pnl) FILTER (WHERE o.net_pnl > 0), 0) AS "topTokenProfitShare",
      MAX(o.token_trade_count)::float / NULLIF(SUM(o.token_trade_count), 0) AS "topTokenTradeShare",
      percentile_cont(0.5) WITHIN GROUP (ORDER BY o.hold_minutes) AS "medianHoldMinutes",
      COUNT(*) FILTER (WHERE o.hold_minutes <= 1440)::float / NULLIF(COUNT(o.net_pnl), 0) AS "closedWithin24hRate",
      COALESCE(e.extreme_pump_ratio, 0) AS "extremePumpEntryRatio",
      COALESCE(e.late_entry_ratio, 0) AS "lateEntryRatio", COALESCE(e.late_exit_ratio, 0) AS "lateExitRatio"
    FROM event_stats e LEFT JOIN outcomes o ON true
    GROUP BY e.meme_trades, e.verified_meme_trades, e.verified_meme_trades_7d, e.active_days_7d,
      e.last_meme_event, e.average_value, e.parser_confidence, e.latest_event, e.rug_ratio,
      e.extreme_pump_ratio, e.late_entry_ratio, e.late_exit_ratio
  `;
  return rows[0] ?? {
    memeTradeCount: 0,
    profitableTradeCount: 0,
    losingTradeCount: 0,
    averageTradeValueUsd: null,
    averageParserConfidence: 0,
    latestEventAt: null,
    estimatedRealizedPnl: null,
    estimatedAverageRoi: null,
    rugExposureRatio: null,
    measuredTokenOutcomes: 0, verifiedMemeTrades: 0, verifiedMemeTrades7d: 0, memeTradeShare: 0,
    activeDays7d: 0, lastMemeEventAt: null, distinctOutcomeTokens: 0, profitFactor: null,
    topTokenProfitShare: null, topTokenTradeShare: null, medianHoldMinutes: null,
    closedWithin24hRate: null, extremePumpEntryRatio: null, lateEntryRatio: null, lateExitRatio: null
  };
}

async function persistWalletBreakdowns(walletId: string) {
  await prisma.$executeRaw`
    INSERT INTO wallet_token_performance (
      wallet_id, token_mint, buy_count, sell_count, estimated_buy_cost_usd,
      estimated_sell_proceeds_usd, estimated_net_pnl_usd, estimated_roi_percent,
      first_event_at, last_event_at, purchased_quantity, sold_quantity,
      transferred_in_quantity, transferred_out_quantity, remaining_quantity,
      estimated_fees_usd, estimated_slippage_usd, true_cost_basis_usd,
      completed_outcome, holding_minutes, entry_context_json, completion_reason, updated_at
    )
    SELECT ${walletId}::uuid, f.token_mint,
      COUNT(*) FILTER (WHERE event_type = 'BUY')::int,
      COUNT(*) FILTER (WHERE event_type = 'SELL')::int,
      f.buy_value, f.sell_value * 0.99,
      CASE WHEN f.completed THEN f.sell_value * 0.99 - f.matched_cost_basis ELSE 0 END,
      CASE WHEN f.completed AND f.buy_value > 0
        THEN 100 * (f.sell_value * 0.99 - f.matched_cost_basis) / NULLIF(f.matched_cost_basis,0) END,
      MIN(COALESCE(event_time, created_at)), MAX(COALESCE(event_time, created_at)),
      f.bought_qty, f.sold_qty, f.received_qty, f.sent_qty, f.remaining_qty,
      (f.buy_value + f.sell_value) * 0.0025, (f.buy_value + f.sell_value) * 0.0075,
      f.matched_cost_basis, f.completed,
      CASE WHEN f.first_buy_at IS NOT NULL AND f.last_sell_at IS NOT NULL
        THEN EXTRACT(EPOCH FROM (f.last_sell_at - f.first_buy_at)) / 60.0 END,
      COALESCE(s.snapshot_json, '{}'::jsonb),
      CASE WHEN f.completed THEN 'SOLD_90_PERCENT_AND_INVENTORY_RECONCILED'
        WHEN f.inventory_closed AND f.sent_qty > 0 THEN 'TRANSFERRED_OUT_NOT_REALIZED'
        WHEN f.remaining_qty > 0 THEN 'OPEN_REMAINING_BALANCE' ELSE 'INCOMPLETE_DATA' END, now()
    FROM (
      SELECT token_mint,
        SUM(CASE WHEN event_type = 'BUY' THEN COALESCE(value_usd, 0) ELSE 0 END) AS buy_value,
        SUM(CASE WHEN event_type = 'SELL' THEN COALESCE(value_usd, 0) ELSE 0 END) AS sell_value,
        SUM(CASE WHEN event_type = 'BUY' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS bought_qty,
        SUM(CASE WHEN event_type = 'SELL' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS sold_qty,
        SUM(CASE WHEN event_type = 'TOKEN_RECEIVE' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS received_qty,
        SUM(CASE WHEN event_type = 'TOKEN_SEND' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) AS sent_qty,
        GREATEST(0, SUM(CASE WHEN event_type IN ('BUY','TOKEN_RECEIVE') THEN ABS(COALESCE(amount, 0))
          WHEN event_type IN ('SELL','TOKEN_SEND') THEN -ABS(COALESCE(amount, 0)) ELSE 0 END)) AS remaining_qty,
        (SUM(CASE WHEN event_type = 'BUY' THEN COALESCE(value_usd,0) ELSE 0 END) * 1.01 *
          LEAST(1, SUM(CASE WHEN event_type='SELL' THEN ABS(COALESCE(amount,0)) ELSE 0 END) /
            NULLIF(SUM(CASE WHEN event_type='BUY' THEN ABS(COALESCE(amount,0)) ELSE 0 END),0))) AS matched_cost_basis,
        (SUM(CASE WHEN event_type = 'BUY' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) > 0
          AND SUM(CASE WHEN event_type = 'SELL' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) >=
            SUM(CASE WHEN event_type = 'BUY' THEN ABS(COALESCE(amount, 0)) ELSE 0 END) * 0.9
          AND GREATEST(0,SUM(CASE WHEN event_type IN ('BUY','TOKEN_RECEIVE') THEN ABS(COALESCE(amount,0))
            WHEN event_type IN ('SELL','TOKEN_SEND') THEN -ABS(COALESCE(amount,0)) ELSE 0 END)) <=
            SUM(CASE WHEN event_type IN ('BUY','TOKEN_RECEIVE') THEN ABS(COALESCE(amount,0)) ELSE 0 END) * 0.1) AS completed,
        (SUM(CASE WHEN event_type IN ('BUY','TOKEN_RECEIVE') THEN ABS(COALESCE(amount,0)) ELSE 0 END) > 0
          AND GREATEST(0,SUM(CASE WHEN event_type IN ('BUY','TOKEN_RECEIVE') THEN ABS(COALESCE(amount,0))
            WHEN event_type IN ('SELL','TOKEN_SEND') THEN -ABS(COALESCE(amount,0)) ELSE 0 END)) <=
            SUM(CASE WHEN event_type IN ('BUY','TOKEN_RECEIVE') THEN ABS(COALESCE(amount,0)) ELSE 0 END) * 0.1) AS inventory_closed,
        MIN(COALESCE(event_time, created_at)) FILTER (WHERE event_type = 'BUY') AS first_buy_at,
        MAX(COALESCE(event_time, created_at)) FILTER (WHERE event_type = 'SELL') AS last_sell_at
      FROM wallet_events WHERE wallet_id = ${walletId}::uuid AND token_mint IS NOT NULL
      GROUP BY token_mint
    ) f
    JOIN wallet_events e ON e.wallet_id = ${walletId}::uuid AND e.token_mint = f.token_mint
    LEFT JOIN LATERAL (
      SELECT snapshot_json FROM candidate_market_snapshots
      WHERE lower(token_address) = lower(f.token_mint)
        AND observed_at <= f.first_buy_at + interval '10 minutes'
      ORDER BY ABS(EXTRACT(EPOCH FROM (observed_at - f.first_buy_at))) LIMIT 1
    ) s ON true
    GROUP BY f.token_mint, f.buy_value, f.sell_value, f.bought_qty, f.sold_qty,
      f.received_qty, f.sent_qty, f.remaining_qty, f.matched_cost_basis, f.completed, f.inventory_closed,
      f.first_buy_at, f.last_sell_at, s.snapshot_json
    ON CONFLICT (wallet_id, token_mint) DO UPDATE SET
      buy_count = EXCLUDED.buy_count, sell_count = EXCLUDED.sell_count,
      estimated_buy_cost_usd = EXCLUDED.estimated_buy_cost_usd,
      estimated_sell_proceeds_usd = EXCLUDED.estimated_sell_proceeds_usd,
      estimated_net_pnl_usd = EXCLUDED.estimated_net_pnl_usd,
      estimated_roi_percent = EXCLUDED.estimated_roi_percent,
      purchased_quantity = EXCLUDED.purchased_quantity, sold_quantity = EXCLUDED.sold_quantity,
      transferred_in_quantity = EXCLUDED.transferred_in_quantity, transferred_out_quantity = EXCLUDED.transferred_out_quantity,
      remaining_quantity = EXCLUDED.remaining_quantity, estimated_fees_usd = EXCLUDED.estimated_fees_usd,
      estimated_slippage_usd = EXCLUDED.estimated_slippage_usd, true_cost_basis_usd = EXCLUDED.true_cost_basis_usd,
      completed_outcome = EXCLUDED.completed_outcome, holding_minutes = EXCLUDED.holding_minutes,
      entry_context_json = EXCLUDED.entry_context_json, completion_reason = EXCLUDED.completion_reason,
      first_event_at = EXCLUDED.first_event_at, last_event_at = EXCLUDED.last_event_at, updated_at = now()
  `;
  await prisma.$executeRaw`
    INSERT INTO wallet_regime_performance (
      wallet_id, market_regime, token_count, completed_outcomes,
      estimated_net_pnl_usd, win_rate, updated_at
    )
    SELECT p.wallet_id, COALESCE(s.meme_market_regime, s.token_regime, 'UNKNOWN'),
      COUNT(*)::int, COUNT(*) FILTER (WHERE p.completed_outcome)::int,
      SUM(p.estimated_net_pnl_usd),
      100.0 * COUNT(*) FILTER (WHERE p.completed_outcome AND p.estimated_net_pnl_usd > 0) /
        NULLIF(COUNT(*) FILTER (WHERE p.completed_outcome), 0), now()
    FROM wallet_token_performance p
    LEFT JOIN LATERAL (
      SELECT meme_market_regime, token_regime FROM candidate_market_snapshots
      WHERE lower(token_address) = lower(p.token_mint)
      ORDER BY observed_at ASC LIMIT 1
    ) s ON true
    WHERE p.wallet_id = ${walletId}::uuid
    GROUP BY p.wallet_id, COALESCE(s.meme_market_regime, s.token_regime, 'UNKNOWN')
    ON CONFLICT (wallet_id, market_regime) DO UPDATE SET
      token_count = EXCLUDED.token_count, completed_outcomes = EXCLUDED.completed_outcomes,
      estimated_net_pnl_usd = EXCLUDED.estimated_net_pnl_usd,
      win_rate = EXCLUDED.win_rate, updated_at = now()
  `;
}

async function persistDayTraderProfile(walletId: string, stats: WalletEventStats) {
  await prisma.$executeRaw`
    INSERT INTO wallet_day_trader_profiles (
      wallet_id, verified_meme_trades, verified_meme_trades_7d, meme_trade_share,
      active_days_7d, last_meme_event_at, completed_outcomes, distinct_outcome_tokens,
      estimated_net_pnl_usd, profit_factor, top_token_profit_share, top_token_trade_share,
      median_hold_minutes, closed_within_24h_rate, extreme_pump_entry_ratio,
      late_entry_ratio, late_exit_ratio, updated_at
    ) VALUES (
      ${walletId}::uuid, ${stats.verifiedMemeTrades}, ${stats.verifiedMemeTrades7d}, ${toNumber(stats.memeTradeShare) ?? 0},
      ${stats.activeDays7d}, ${stats.lastMemeEventAt}, ${stats.measuredTokenOutcomes}, ${stats.distinctOutcomeTokens},
      ${toNumber(stats.estimatedRealizedPnl) ?? 0}, ${toNumber(stats.profitFactor)}, ${toNumber(stats.topTokenProfitShare)},
      ${toNumber(stats.topTokenTradeShare)}, ${toNumber(stats.medianHoldMinutes)}, ${toNumber(stats.closedWithin24hRate)},
      ${toNumber(stats.extremePumpEntryRatio)}, ${toNumber(stats.lateEntryRatio)}, ${toNumber(stats.lateExitRatio)}, now()
    ) ON CONFLICT (wallet_id) DO UPDATE SET
      verified_meme_trades = EXCLUDED.verified_meme_trades,
      verified_meme_trades_7d = EXCLUDED.verified_meme_trades_7d,
      meme_trade_share = EXCLUDED.meme_trade_share, active_days_7d = EXCLUDED.active_days_7d,
      last_meme_event_at = EXCLUDED.last_meme_event_at, completed_outcomes = EXCLUDED.completed_outcomes,
      distinct_outcome_tokens = EXCLUDED.distinct_outcome_tokens,
      estimated_net_pnl_usd = EXCLUDED.estimated_net_pnl_usd, profit_factor = EXCLUDED.profit_factor,
      top_token_profit_share = EXCLUDED.top_token_profit_share, top_token_trade_share = EXCLUDED.top_token_trade_share,
      median_hold_minutes = EXCLUDED.median_hold_minutes, closed_within_24h_rate = EXCLUDED.closed_within_24h_rate,
      extreme_pump_entry_ratio = EXCLUDED.extreme_pump_entry_ratio, late_entry_ratio = EXCLUDED.late_entry_ratio,
      late_exit_ratio = EXCLUDED.late_exit_ratio, updated_at = now()
  `;
}

export const walletRankingService = {
  async rankWallet(wallet: TrackedWalletRecord, globalProviderOnline = solanaReadClient.isConfigured()) {
    await persistTokenClassifications(wallet.id).catch(() => undefined);
    await persistWalletBreakdowns(wallet.id).catch(() => undefined);
    const stats = await loadWalletStats(wallet.id);
    await persistDayTraderProfile(wallet.id, stats).catch(() => undefined);
    const score = walletScoreCalculator.calculate({
      wallet: {
        ...wallet,
        estimatedRealizedPnl: stats.estimatedRealizedPnl,
        estimatedAverageRoi: stats.estimatedAverageRoi,
        rugExposureRatio: stats.rugExposureRatio
      },
      memeTradeCount: stats.verifiedMemeTrades,
      profitableTradeCount: stats.profitableTradeCount,
      losingTradeCount: stats.losingTradeCount,
      averageTradeValueUsd: toNumber(stats.averageTradeValueUsd),
      averageParserConfidence: stats.averageParserConfidence,
      latestEventAt: stats.latestEventAt,
      rugExposureRatio: toNumber(stats.rugExposureRatio) ?? 0
    });
    const providerHealthy = Boolean(
      wallet.lastSuccessfulPollAt &&
      Date.now() - wallet.lastSuccessfulPollAt.getTime() <= 24 * 60 * 60_000 &&
      wallet.providerHealthStatus === "HEALTHY"
    );
    const memeActivityAgeHours = stats.lastMemeEventAt
      ? Math.max(0, (Date.now() - stats.lastMemeEventAt.getTime()) / 3_600_000) : null;
    const qualification = walletEligibilityService.canBeRanked({
      walletScore: score.walletScore,
      memeTradeCount: score.memeTradeCount,
      parserConfidenceAvg: score.parserConfidenceAvg,
      staleDays: score.staleDays,
      rugExposureRatio: score.rugExposureRatio,
      estimatedWinRate: score.estimatedWinRate,
      averageTradeValueUsd: score.averageTradeValueUsd,
      estimatedRealizedPnl: toNumber(stats.estimatedRealizedPnl) ?? 0,
      measuredTokenOutcomes: stats.measuredTokenOutcomes,
      sampleAdjustedConfidence: score.sampleAdjustedConfidence,
      verifiedMemeTrades: stats.verifiedMemeTrades,
      verifiedMemeTrades7d: stats.verifiedMemeTrades7d,
      memeTradeShare: toNumber(stats.memeTradeShare) ?? 0,
      activeDays7d: stats.activeDays7d,
      memeActivityAgeHours,
      distinctOutcomeTokens: stats.distinctOutcomeTokens,
      profitFactor: toNumber(stats.profitFactor),
      topTokenProfitShare: toNumber(stats.topTokenProfitShare),
      topTokenTradeShare: toNumber(stats.topTokenTradeShare),
      medianHoldMinutes: toNumber(stats.medianHoldMinutes),
      closedWithin24hRate: toNumber(stats.closedWithin24hRate),
      extremePumpEntryRatio: toNumber(stats.extremePumpEntryRatio),
      lateEntryRatio: toNumber(stats.lateEntryRatio),
      lateExitRatio: toNumber(stats.lateExitRatio),
      providerHealthy,
      isBlacklisted: wallet.isBlacklisted
    });
    const obviousAbuse = /abuse|sybil|wash trad|bot farm|coordinated manipulation/i.test(
      `${wallet.rejectionReason ?? ""} ${wallet.notes ?? ""}`
    );
    const learning = walletEligibilityService.canBeLearningCandidate({
      verifiedMemeTrades7d: stats.verifiedMemeTrades7d,
      memeActivityAgeHours,
      parserConfidenceAvg: stats.averageParserConfidence,
      rugExposureRatio: score.rugExposureRatio,
      globalProviderOnline,
      isBlacklisted: wallet.isBlacklisted,
      obviousAbuse
    });
    const learningAgeHours = wallet.learningPollStartedAt
      ? Math.max(0, (Date.now() - wallet.learningPollStartedAt.getTime()) / 3_600_000)
      : null;
    const immediateLearningRemoval = wallet.isBlacklisted || obviousAbuse || score.rugExposureRatio > env.maxRugExposureRatio;
    const protectedLearningTenure = wallet.trackingStatus === "LEARNING_POLL" &&
      wallet.learningSuccessfulPollCount < 2 &&
      (learningAgeHours ?? 0) < 72 &&
      !immediateLearningRemoval;
    const eligibility = qualification.eligible
      ? qualification
      : learning.eligible
        ? { eligible: false, state: "NEEDS_MORE_DATA", reason: learning.reason }
        : protectedLearningTenure
          ? { eligible: false, state: "NEEDS_MORE_DATA", reason: `collecting bootstrap evidence (${wallet.learningSuccessfulPollCount}/2 successful polls)` }
        : { eligible: false, state: "REJECTED", reason: learning.reason };

    const adjustedScore = wallet.isManuallyPinned || eligibility.eligible
      ? score
      : eligibility.state === "NEEDS_MORE_DATA"
        ? { ...score, walletScore: Math.min(score.walletScore, 59), rankingLabel: "NEEDS_MORE_DATA" }
        : { ...score, walletScore: Math.min(score.walletScore, 59), rankingLabel: score.walletScore >= 40 ? "WATCHLIST" : "REJECTED" };
    const trackingStatus = wallet.isManuallyPinned
      ? "MANUAL_PINNED"
      : immediateLearningRemoval
        ? wallet.isBlacklisted ? "BLACKLISTED" : "PAUSED"
      : eligibility.eligible
        ? wallet.trackingStatus
        : eligibility.state === "NEEDS_MORE_DATA"
          ? wallet.trackingStatus === "LEARNING_POLL" ? "LEARNING_POLL" : "NEEDS_MORE_DATA"
          : "CANDIDATE";
    const rejectionReason = eligibility.eligible || wallet.isManuallyPinned || eligibility.state === "NEEDS_MORE_DATA" ? null : eligibility.reason;
    await trackedWalletRepository.updateRanking(wallet.id, {
      ...adjustedScore,
      estimatedRealizedPnl: toNumber(stats.estimatedRealizedPnl),
      estimatedAverageRoi: toNumber(stats.estimatedAverageRoi),
      trackingStatus,
      rank: wallet.rank,
      rejectionReason,
      activeSubscription: wallet.activeSubscription
    });
    if (eligibility.eligible || wallet.isManuallyPinned) {
      console.info("[WALLET_QUALIFIED]", { wallet: wallet.address, score: adjustedScore.walletScore, label: adjustedScore.rankingLabel });
    } else if (eligibility.state === "NEEDS_MORE_DATA") {
      console.info("[WALLET_NEEDS_MORE_DATA]", { wallet: wallet.address, reason: eligibility.reason, score: adjustedScore.walletScore });
    } else {
      console.info("[WALLET_REJECTED_QUALITY_GATE]", { wallet: wallet.address, reason: eligibility.reason, score: adjustedScore.walletScore });
    }
    return {
      wallet: mapTrackedWallet({ ...wallet, ...{
        walletScore: adjustedScore.walletScore,
        rankingLabel: adjustedScore.rankingLabel,
        dataQualityScore: adjustedScore.dataQualityScore,
        memeTradeCount: adjustedScore.memeTradeCount,
        profitableTradeCount: adjustedScore.profitableTradeCount,
        losingTradeCount: adjustedScore.losingTradeCount,
        estimatedAverageRoi: adjustedScore.estimatedAverageRoi,
        estimatedWinRate: adjustedScore.estimatedWinRate,
        rugExposureRatio: adjustedScore.rugExposureRatio,
        staleDays: adjustedScore.staleDays,
        parserConfidenceAvg: adjustedScore.parserConfidenceAvg,
        rejectionReason,
        trackingStatus
      } }),
      score: adjustedScore,
      eligibility
    };
  },

  async rankAllWallets() {
    await trackedWalletRepository.refreshProviderLifecycle();
    const providerHealth = await solanaReadClient.getHealthStatus();
    const globalProviderOnline = providerHealth.configured && providerHealth.rpcOnline;
    const wallets = await trackedWalletRepository.eligibleForRanking();
    const ranked = [];
    for (const wallet of wallets) {
      ranked.push(await this.rankWallet(wallet, globalProviderOnline));
    }
    return ranked;
  },

  async getRankings() {
    const wallets = await trackedWalletRepository.list();
    return wallets.map(mapTrackedWallet);
  }
};
