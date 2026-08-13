import { prisma } from "../client.js";
import type { TradeOutcomeAnalysis } from "../../services/learning/types.js";

function n(value: unknown) {
  if (value === null || value === undefined) return null;
  return Number((value as { toString?: () => string }).toString ? (value as { toString: () => string }).toString() : value);
}

export function mapTradeOutcome(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    paperPositionId: String(row.paperPositionId),
    buySignalId: row.buySignalId ? String(row.buySignalId) : null,
    strategyConfigVersionId: row.strategyConfigVersionId ? String(row.strategyConfigVersionId) : null,
    tokenAddress: String(row.tokenAddress),
    pairAddress: String(row.pairAddress),
    outcomeLabel: String(row.outcomeLabel),
    finalReturnPercent: n(row.finalReturnPercent) ?? 0,
    finalReturnMultiple: n(row.finalReturnMultiple) ?? 1,
    realizedPnlUsd: n(row.realizedPnlUsd) ?? 0,
    maxGainPercent: n(row.maxGainPercent) ?? 0,
    maxGainMultiple: n(row.maxGainMultiple) ?? 1,
    maxDrawdownPercent: n(row.maxDrawdownPercent) ?? 0,
    timeToMaxGainMinutes: n(row.timeToMaxGainMinutes),
    timeTo2xMinutes: n(row.timeTo2xMinutes),
    timeTo3xMinutes: n(row.timeTo3xMinutes),
    timeTo5xMinutes: n(row.timeTo5xMinutes),
    holdTimeMinutes: n(row.holdTimeMinutes) ?? 0,
    exitReason: row.exitReason ? String(row.exitReason) : null,
    didHit2x: Boolean(row.didHit2x),
    didHit3x: Boolean(row.didHit3x),
    didHit5x: Boolean(row.didHit5x),
    didStopOut: Boolean(row.didStopOut),
    didEmergencyExit: Boolean(row.didEmergencyExit),
    didSmartWalletDumpBeforeExit: Boolean(row.didSmartWalletDumpBeforeExit),
    didLiquidityCollapse: Boolean(row.didLiquidityCollapse),
    didVolumeDie: Boolean(row.didVolumeDie),
    wasEntryOverextended: Boolean(row.wasEntryOverextended),
    wasLiquidityTooLow: Boolean(row.wasLiquidityTooLow),
    wasSmartWalletConfirmationUseful: Boolean(row.wasSmartWalletConfirmationUseful),
    wasMomentumUseful: Boolean(row.wasMomentumUseful),
    wasExitGood: Boolean(row.wasExitGood),
    wasExitTooEarly: Boolean(row.wasExitTooEarly),
    wasExitTooLate: Boolean(row.wasExitTooLate),
    tradeQualityScore: n(row.tradeQualityScore) ?? 0,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt)
  };
}

const selectOutcome = `
  id, paper_position_id AS "paperPositionId", buy_signal_id AS "buySignalId",
  strategy_config_version_id AS "strategyConfigVersionId", token_address AS "tokenAddress",
  pair_address AS "pairAddress", outcome_label AS "outcomeLabel", final_return_percent AS "finalReturnPercent",
  final_return_multiple AS "finalReturnMultiple", realized_pnl_usd AS "realizedPnlUsd",
  max_gain_percent AS "maxGainPercent", max_gain_multiple AS "maxGainMultiple",
  max_drawdown_percent AS "maxDrawdownPercent", time_to_max_gain_minutes AS "timeToMaxGainMinutes",
  time_to_2x_minutes AS "timeTo2xMinutes", time_to_3x_minutes AS "timeTo3xMinutes",
  time_to_5x_minutes AS "timeTo5xMinutes", hold_time_minutes AS "holdTimeMinutes",
  exit_reason AS "exitReason", did_hit_2x AS "didHit2x", did_hit_3x AS "didHit3x",
  did_hit_5x AS "didHit5x", did_stop_out AS "didStopOut", did_emergency_exit AS "didEmergencyExit",
  did_smart_wallet_dump_before_exit AS "didSmartWalletDumpBeforeExit", did_liquidity_collapse AS "didLiquidityCollapse",
  did_volume_die AS "didVolumeDie", was_entry_overextended AS "wasEntryOverextended",
  was_liquidity_too_low AS "wasLiquidityTooLow", was_smart_wallet_confirmation_useful AS "wasSmartWalletConfirmationUseful",
  was_momentum_useful AS "wasMomentumUseful", was_exit_good AS "wasExitGood",
  was_exit_too_early AS "wasExitTooEarly", was_exit_too_late AS "wasExitTooLate",
  trade_quality_score AS "tradeQualityScore", created_at AS "createdAt"
`;

export const tradeOutcomeRepository = {
  async learningTelemetryCompleteness(paperPositionId: string) {
    const rows = await prisma.$queryRaw<Array<{
      strategyConfigVersionId: string | null;
      hasEntryContext: boolean;
      timelineSnapshots: number;
      fillCount: number;
      completedOrderCount: number;
    }>>`
      SELECT f.strategy_config_version_id AS "strategyConfigVersionId",
        (f.buy_signal_id IS NOT NULL AND b.decision_context_json IS NOT NULL) AS "hasEntryContext",
        (SELECT count(*)::int FROM position_market_timeline t WHERE t.paper_position_id = p.id) AS "timelineSnapshots",
        (SELECT count(*)::int FROM paper_fills pf WHERE pf.paper_position_id = p.id) AS "fillCount",
        (SELECT count(*)::int FROM paper_orders po
          WHERE po.position_id = p.id AND po.status IN ('FILLED', 'PARTIALLY_FILLED')) AS "completedOrderCount"
      FROM paper_positions p
      LEFT JOIN trade_feature_snapshots f
        ON f.paper_position_id = p.id AND f.snapshot_type = 'ENTRY'
      LEFT JOIN buy_signals b ON b.id = f.buy_signal_id
      WHERE p.id = ${paperPositionId}::uuid
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return { complete: false, reasons: ["POSITION_NOT_FOUND"] };
    const reasons = [
      row.strategyConfigVersionId ? null : "MISSING_STRATEGY_VERSION",
      row.hasEntryContext ? null : "MISSING_ENTRY_DECISION_CONTEXT",
      row.timelineSnapshots >= 4 ? null : "INSUFFICIENT_POSITION_TIMELINE",
      row.fillCount > 0 ? null : "MISSING_PAPER_FILLS",
      row.completedOrderCount > 0 ? null : "MISSING_COMPLETED_PAPER_ORDER"
    ].filter((value): value is string => Boolean(value));
    return {
      complete: reasons.length === 0,
      reasons,
      strategyConfigVersionId: row.strategyConfigVersionId,
      timelineSnapshots: row.timelineSnapshots,
      fillCount: row.fillCount,
      completedOrderCount: row.completedOrderCount
    };
  },

  async upsert(input: TradeOutcomeAnalysis) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO trade_outcomes (
        paper_position_id, buy_signal_id, strategy_config_version_id, token_address, pair_address,
        outcome_label, final_return_percent, final_return_multiple, realized_pnl_usd, max_gain_percent,
        max_gain_multiple, max_drawdown_percent, time_to_max_gain_minutes, time_to_2x_minutes,
        time_to_3x_minutes, time_to_5x_minutes, hold_time_minutes, exit_reason, did_hit_2x,
        did_hit_3x, did_hit_5x, did_stop_out, did_emergency_exit, did_smart_wallet_dump_before_exit,
        did_liquidity_collapse, did_volume_die, was_entry_overextended, was_liquidity_too_low,
        was_smart_wallet_confirmation_useful, was_momentum_useful, was_exit_good, was_exit_too_early,
        was_exit_too_late, trade_quality_score
      )
      VALUES (
        ${input.paperPositionId}::uuid, ${input.buySignalId ?? null}::uuid, ${input.strategyConfigVersionId ?? null}::uuid,
        ${input.tokenAddress}, ${input.pairAddress}, ${input.outcomeLabel}, ${input.finalReturnPercent},
        ${input.finalReturnMultiple}, ${input.realizedPnlUsd}, ${input.maxGainPercent}, ${input.maxGainMultiple},
        ${input.maxDrawdownPercent}, ${input.timeToMaxGainMinutes}, ${input.timeTo2xMinutes}, ${input.timeTo3xMinutes},
        ${input.timeTo5xMinutes}, ${input.holdTimeMinutes}, ${input.exitReason}, ${input.didHit2x}, ${input.didHit3x},
        ${input.didHit5x}, ${input.didStopOut}, ${input.didEmergencyExit}, ${input.didSmartWalletDumpBeforeExit},
        ${input.didLiquidityCollapse}, ${input.didVolumeDie}, ${input.wasEntryOverextended}, ${input.wasLiquidityTooLow},
        ${input.wasSmartWalletConfirmationUseful}, ${input.wasMomentumUseful}, ${input.wasExitGood},
        ${input.wasExitTooEarly}, ${input.wasExitTooLate}, ${input.tradeQualityScore}
      )
      ON CONFLICT (paper_position_id) DO UPDATE SET
        buy_signal_id = EXCLUDED.buy_signal_id,
        strategy_config_version_id = EXCLUDED.strategy_config_version_id,
        token_address = EXCLUDED.token_address,
        pair_address = EXCLUDED.pair_address,
        outcome_label = EXCLUDED.outcome_label,
        final_return_percent = EXCLUDED.final_return_percent,
        final_return_multiple = EXCLUDED.final_return_multiple,
        realized_pnl_usd = EXCLUDED.realized_pnl_usd,
        max_gain_percent = EXCLUDED.max_gain_percent,
        max_gain_multiple = EXCLUDED.max_gain_multiple,
        max_drawdown_percent = EXCLUDED.max_drawdown_percent,
        time_to_max_gain_minutes = EXCLUDED.time_to_max_gain_minutes,
        time_to_2x_minutes = EXCLUDED.time_to_2x_minutes,
        time_to_3x_minutes = EXCLUDED.time_to_3x_minutes,
        time_to_5x_minutes = EXCLUDED.time_to_5x_minutes,
        hold_time_minutes = EXCLUDED.hold_time_minutes,
        exit_reason = EXCLUDED.exit_reason,
        did_hit_2x = EXCLUDED.did_hit_2x,
        did_hit_3x = EXCLUDED.did_hit_3x,
        did_hit_5x = EXCLUDED.did_hit_5x,
        did_stop_out = EXCLUDED.did_stop_out,
        did_emergency_exit = EXCLUDED.did_emergency_exit,
        did_smart_wallet_dump_before_exit = EXCLUDED.did_smart_wallet_dump_before_exit,
        did_liquidity_collapse = EXCLUDED.did_liquidity_collapse,
        did_volume_die = EXCLUDED.did_volume_die,
        was_entry_overextended = EXCLUDED.was_entry_overextended,
        was_liquidity_too_low = EXCLUDED.was_liquidity_too_low,
        was_smart_wallet_confirmation_useful = EXCLUDED.was_smart_wallet_confirmation_useful,
        was_momentum_useful = EXCLUDED.was_momentum_useful,
        was_exit_good = EXCLUDED.was_exit_good,
        was_exit_too_early = EXCLUDED.was_exit_too_early,
        was_exit_too_late = EXCLUDED.was_exit_too_late,
        trade_quality_score = EXCLUDED.trade_quality_score
      RETURNING ${selectOutcome}
    `;
    return mapTradeOutcome(rows[0]);
  },

  async list(input: { limit?: number; strategyConfigVersionId?: string | null; through?: Date | null } = {}) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectOutcome}
       FROM trade_outcomes
       WHERE ($1::uuid IS NULL OR strategy_config_version_id = $1::uuid)
         AND ($3::timestamptz IS NULL OR created_at <= $3::timestamptz)
       ORDER BY created_at DESC
       LIMIT $2`,
      input.strategyConfigVersionId ?? null,
      Math.min(input.limit ?? 100, 500),
      input.through ?? null
    );
    return rows.map(mapTradeOutcome);
  },

  async count(strategyConfigVersionId?: string) {
    const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count FROM trade_outcomes
      WHERE (${strategyConfigVersionId ?? null}::uuid IS NULL
        OR strategy_config_version_id = ${strategyConfigVersionId ?? null}::uuid)
    `;
    return Number(rows[0]?.count ?? 0);
  },

  async countCreatedInCohort(input: {
    strategyConfigVersionId: string;
    after?: Date | null;
    through: Date;
  }) {
    const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM trade_outcomes
      WHERE strategy_config_version_id = ${input.strategyConfigVersionId}::uuid
        AND (${input.after ?? null}::timestamptz IS NULL OR created_at > ${input.after ?? null}::timestamptz)
        AND created_at <= ${input.through}::timestamptz
    `;
    return Number(rows[0]?.count ?? 0);
  },

  async unanalyzedClosedPositions(limit = 50, strategyConfigVersionId?: string) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT p.id
       FROM paper_positions p
       LEFT JOIN trade_outcomes o ON o.paper_position_id = p.id
       JOIN trade_feature_snapshots f
         ON f.paper_position_id = p.id AND f.snapshot_type = 'ENTRY'
       WHERE p.paper_account_id IS NOT NULL
         AND p.status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
         AND o.id IS NULL
         AND ($2::uuid IS NULL OR f.strategy_config_version_id = $2::uuid)
       ORDER BY COALESCE(p.closed_at, p.updated_at) ASC
       LIMIT $1`,
      Math.min(limit, 200),
      strategyConfigVersionId ?? null
    );
    return rows.map((row) => String(row.id));
  }
};
