import { prisma } from "../client.js";
import type { SellSignalPreview } from "../../services/sellSignalEngine.js";

type DecimalLike = { toString(): string } | number | null;

export type SellSignalEventRecord = {
  id: string;
  paperPositionId: string;
  tokenAddress: string | null;
  pairAddress: string | null;
  evaluatedAt: Date;
  signalType: string;
  action: string;
  confidence: DecimalLike;
  reasonJson: unknown;
  suggestedExitPct: DecimalLike;
  priceUsd: DecimalLike;
  liquidityUsd: DecimalLike;
  walletSellClusterCount: number;
  simulatedFillPriceUsd: DecimalLike;
  expectedSlippageBps: number;
  ruleVersion: string;
  latencyMs: number;
  createdAt: Date;
};

function numberOrNull(value: DecimalLike) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

export function mapSellSignalEvent(row: SellSignalEventRecord) {
  return {
    id: row.id,
    paperPositionId: row.paperPositionId,
    tokenAddress: row.tokenAddress,
    pairAddress: row.pairAddress,
    evaluatedAt: row.evaluatedAt.toISOString(),
    signalType: row.signalType,
    action: row.action,
    confidence: numberOrNull(row.confidence) ?? 0,
    reasonJson: row.reasonJson,
    suggestedExitPct: numberOrNull(row.suggestedExitPct),
    priceUsd: numberOrNull(row.priceUsd),
    liquidityUsd: numberOrNull(row.liquidityUsd),
    walletSellClusterCount: row.walletSellClusterCount,
    simulatedFillPriceUsd: numberOrNull(row.simulatedFillPriceUsd),
    expectedSlippageBps: row.expectedSlippageBps,
    ruleVersion: row.ruleVersion,
    latencyMs: row.latencyMs,
    createdAt: row.createdAt.toISOString()
  };
}

export const sellSignalEventRepository = {
  async create(input: {
    preview: SellSignalPreview;
    tokenAddress?: string | null;
    pairAddress?: string | null;
    priceUsd?: number | null;
    liquidityUsd?: number | null;
    walletSellClusterCount?: number;
    simulatedFillPriceUsd?: number | null;
    expectedSlippageBps?: number;
    latencyMs?: number;
  }) {
    const rows = await prisma.$queryRaw<SellSignalEventRecord[]>`
      INSERT INTO sell_signal_events (
        paper_position_id, token_address, pair_address, evaluated_at, signal_type, action, confidence, reason_json,
        suggested_exit_pct, price_usd, liquidity_usd, wallet_sell_cluster_count,
        simulated_fill_price_usd, expected_slippage_bps, rule_version, latency_ms
      )
      VALUES (
        ${input.preview.positionId}::uuid,
        ${input.tokenAddress ?? null},
        ${input.pairAddress ?? null},
        now(),
        ${input.preview.signalType},
        ${input.preview.action},
        ${input.preview.confidence},
        ${JSON.stringify(input.preview.reason)}::jsonb,
        ${input.preview.suggestedExitPct},
        ${input.priceUsd ?? null},
        ${input.liquidityUsd ?? null},
        ${input.walletSellClusterCount ?? 0},
        ${input.simulatedFillPriceUsd ?? null},
        ${input.expectedSlippageBps ?? 0},
        ${input.preview.ruleVersion},
        ${input.latencyMs ?? 0}
      )
      RETURNING
        id, paper_position_id AS "paperPositionId", token_address AS "tokenAddress", pair_address AS "pairAddress",
        evaluated_at AS "evaluatedAt", signal_type AS "signalType", action,
        confidence, reason_json AS "reasonJson", suggested_exit_pct AS "suggestedExitPct",
        price_usd AS "priceUsd", liquidity_usd AS "liquidityUsd",
        wallet_sell_cluster_count AS "walletSellClusterCount",
        simulated_fill_price_usd AS "simulatedFillPriceUsd", expected_slippage_bps AS "expectedSlippageBps",
        rule_version AS "ruleVersion", latency_ms AS "latencyMs", created_at AS "createdAt"
    `;
    return mapSellSignalEvent(rows[0]);
  },

  async latestForPosition(positionId: string, limit = 10) {
    const rows = await prisma.$queryRaw<SellSignalEventRecord[]>`
      SELECT
        id, paper_position_id AS "paperPositionId", signal_type AS "signalType", action,
        token_address AS "tokenAddress", pair_address AS "pairAddress", evaluated_at AS "evaluatedAt",
        confidence, reason_json AS "reasonJson", suggested_exit_pct AS "suggestedExitPct",
        price_usd AS "priceUsd", liquidity_usd AS "liquidityUsd",
        wallet_sell_cluster_count AS "walletSellClusterCount",
        simulated_fill_price_usd AS "simulatedFillPriceUsd", expected_slippage_bps AS "expectedSlippageBps",
        rule_version AS "ruleVersion", latency_ms AS "latencyMs", created_at AS "createdAt"
      FROM sell_signal_events
      WHERE paper_position_id = ${positionId}::uuid
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    return rows.map(mapSellSignalEvent);
  },

  async telemetry() {
    const rows = await prisma.$queryRaw<Array<{
      totalSignals: number;
      sellFullCount: number;
      sellPartialCount: number;
      holdCount: number;
      averageConfidence: DecimalLike;
      averageSimulatedSlippageBps: DecimalLike;
      averageLatencyMs: DecimalLike;
      p50LatencyMs: DecimalLike;
      p95LatencyMs: DecimalLike;
      lastSignalAt: Date | null;
    }>>`
      SELECT
        COUNT(*)::int AS "totalSignals",
        COUNT(*) FILTER (WHERE action = 'SELL_FULL')::int AS "sellFullCount",
        COUNT(*) FILTER (WHERE action = 'SELL_PARTIAL')::int AS "sellPartialCount",
        COUNT(*) FILTER (WHERE action = 'HOLD')::int AS "holdCount",
        AVG(confidence) AS "averageConfidence",
        AVG(expected_slippage_bps) AS "averageSimulatedSlippageBps",
        AVG(latency_ms) AS "averageLatencyMs",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms) AS "p50LatencyMs",
        percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS "p95LatencyMs",
        MAX(created_at) AS "lastSignalAt"
      FROM sell_signal_events
    `;
    const row = rows[0];
    return {
      totalSignals: row?.totalSignals ?? 0,
      sellFullCount: row?.sellFullCount ?? 0,
      sellPartialCount: row?.sellPartialCount ?? 0,
      holdCount: row?.holdCount ?? 0,
      averageConfidence: numberOrNull(row?.averageConfidence ?? null) ?? 0,
      averageSimulatedSlippageBps: numberOrNull(row?.averageSimulatedSlippageBps ?? null) ?? 0,
      averageLatencyMs: numberOrNull(row?.averageLatencyMs ?? null) ?? 0,
      p50LatencyMs: numberOrNull(row?.p50LatencyMs ?? null) ?? 0,
      p95LatencyMs: numberOrNull(row?.p95LatencyMs ?? null) ?? 0,
      lastSignalAt: row?.lastSignalAt?.toISOString() ?? null
    };
  }
};
