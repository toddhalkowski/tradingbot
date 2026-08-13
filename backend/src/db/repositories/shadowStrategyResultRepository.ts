import { Prisma } from "@prisma/client";
import { prisma } from "../client.js";

function mapRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    activeConfigVersionId: row.activeConfigVersionId ? String(row.activeConfigVersionId) : null,
    shadowConfigVersionId: row.shadowConfigVersionId ? String(row.shadowConfigVersionId) : null,
    tokenAddress: String(row.tokenAddress),
    pairAddress: String(row.pairAddress),
    buySignalId: row.buySignalId ? String(row.buySignalId) : null,
    activeDecision: String(row.activeDecision),
    shadowDecision: String(row.shadowDecision),
    activeScore: Number(row.activeScore),
    shadowScore: Number(row.shadowScore),
    activeWouldBuy: Boolean(row.activeWouldBuy),
    shadowWouldBuy: Boolean(row.shadowWouldBuy),
    actualOutcomeIfAvailable: row.actualOutcomeIfAvailable ? String(row.actualOutcomeIfAvailable) : null,
    paperPositionId: row.paperPositionId ? String(row.paperPositionId) : null,
    positionStatus: row.positionStatus ? String(row.positionStatus) : null,
    estimatedDifference: row.estimatedDifferenceJson as Record<string, unknown> | null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt)
  };
}

const selectShadow = `
  id, active_config_version_id AS "activeConfigVersionId", shadow_config_version_id AS "shadowConfigVersionId",
  token_address AS "tokenAddress", pair_address AS "pairAddress", buy_signal_id AS "buySignalId",
  active_decision AS "activeDecision", shadow_decision AS "shadowDecision", active_score AS "activeScore",
  shadow_score AS "shadowScore", active_would_buy AS "activeWouldBuy", shadow_would_buy AS "shadowWouldBuy",
  actual_outcome_if_available AS "actualOutcomeIfAvailable", estimated_difference_json AS "estimatedDifferenceJson",
  (SELECT p.id FROM paper_positions p WHERE p.buy_signal_id = shadow_strategy_results.buy_signal_id ORDER BY p.created_at DESC LIMIT 1) AS "paperPositionId",
  (SELECT p.status FROM paper_positions p WHERE p.buy_signal_id = shadow_strategy_results.buy_signal_id ORDER BY p.created_at DESC LIMIT 1) AS "positionStatus",
  created_at AS "createdAt"
`;

export const shadowStrategyResultRepository = {
  async create(input: {
    activeConfigVersionId?: string | null;
    shadowConfigVersionId?: string | null;
    tokenAddress: string;
    pairAddress: string;
    buySignalId?: string | null;
    activeDecision: string;
    shadowDecision: string;
    activeScore: number;
    shadowScore: number;
    activeWouldBuy: boolean;
    shadowWouldBuy: boolean;
    actualOutcomeIfAvailable?: string | null;
    estimatedDifferenceJson?: Record<string, unknown> | null;
  }) {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO shadow_strategy_results (
        active_config_version_id, shadow_config_version_id, token_address, pair_address, buy_signal_id,
        active_decision, shadow_decision, active_score, shadow_score, active_would_buy, shadow_would_buy,
        actual_outcome_if_available, estimated_difference_json
      )
      VALUES (
        ${input.activeConfigVersionId ?? null}::uuid, ${input.shadowConfigVersionId ?? null}::uuid,
        ${input.tokenAddress}, ${input.pairAddress}, ${input.buySignalId ?? null}::uuid, ${input.activeDecision},
        ${input.shadowDecision}, ${input.activeScore}, ${input.shadowScore}, ${input.activeWouldBuy},
        ${input.shadowWouldBuy}, ${input.actualOutcomeIfAvailable ?? null},
        ${(input.estimatedDifferenceJson ?? Prisma.JsonNull) as Prisma.InputJsonValue}
      )
      RETURNING ${selectShadow}
    `;
    return mapRow(rows[0]);
  },

  async list(limit = 100) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${selectShadow}
       FROM shadow_strategy_results
       ORDER BY created_at DESC
       LIMIT $1`,
      Math.min(limit, 500)
    );
    return rows.map(mapRow);
  },

  async finalizeForSignal(input: {
    buySignalId: string;
    outcomeLabel: string;
    finalReturnPercent: number;
    realizedPnlUsd: number;
    maxDrawdownPercent: number;
  }) {
    return prisma.$executeRaw`
      UPDATE shadow_strategy_results
      SET actual_outcome_if_available = ${input.outcomeLabel},
          estimated_difference_json =
            COALESCE(estimated_difference_json, '{}'::jsonb) ||
            jsonb_build_object(
              'actualFinalReturnPercent', ${input.finalReturnPercent},
              'actualRealizedPnlUsd', ${input.realizedPnlUsd},
              'actualMaxDrawdownPercent', ${input.maxDrawdownPercent},
              'actualExecutionCostPercent', COALESCE((
                SELECT SUM(
                  COALESCE(pf.fee_usd, 0) +
                  COALESCE(pf.network_fee_usd, 0) +
                  COALESCE(pf.routing_fee_usd, 0)
                ) / NULLIF(MAX(pp.initial_position_size_usd), 0) * 100
                FROM paper_positions pp
                JOIN paper_fills pf ON pf.paper_position_id = pp.id
                WHERE pp.buy_signal_id = ${input.buySignalId}::uuid
              ), 0),
              'outcomeRecordedAt', now()
            )
      WHERE buy_signal_id = ${input.buySignalId}::uuid
    `;
  },

  async repairMissingFinalizations() {
    return prisma.$executeRaw`
      UPDATE shadow_strategy_results ssr
      SET actual_outcome_if_available = trade.outcome_label,
          estimated_difference_json =
            COALESCE(ssr.estimated_difference_json, '{}'::jsonb) ||
            jsonb_build_object(
              'actualFinalReturnPercent', trade.final_return_percent,
              'actualRealizedPnlUsd', trade.realized_pnl_usd,
              'actualMaxDrawdownPercent', trade.max_drawdown_percent,
              'actualExecutionCostPercent', COALESCE((
                SELECT SUM(
                  COALESCE(pf.fee_usd, 0) +
                  COALESCE(pf.network_fee_usd, 0) +
                  COALESCE(pf.routing_fee_usd, 0)
                ) / NULLIF(MAX(pp.initial_position_size_usd), 0) * 100
                FROM paper_positions pp
                JOIN paper_fills pf ON pf.paper_position_id = pp.id
                WHERE pp.id = trade.paper_position_id
              ), 0),
              'outcomeRecordedAt', now(),
              'outcomeFinalizationSource', 'RECONCILIATION'
            )
      FROM trade_outcomes trade
      WHERE ssr.actual_outcome_if_available IS NULL
        AND ssr.buy_signal_id IS NOT NULL
        AND trade.buy_signal_id = ssr.buy_signal_id
    `;
  }
};
