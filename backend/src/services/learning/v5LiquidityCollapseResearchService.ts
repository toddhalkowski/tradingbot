import { prisma } from "../../db/client.js";
import { onChainOwnershipRiskService } from "../buyStrategy/onChainOwnershipRiskService.js";

const RESEARCH_VERSION = "v5-liquidity-ownership-funding-shadow-v1";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function liquidityFromSnapshot(value: unknown) {
  const snapshot = object(value);
  const pair = object(snapshot.pair);
  const market = object(snapshot.market);
  const valueNumber = Number(pair.liquidityUsd ?? market.liquidityUsd ?? snapshot.liquidityUsd);
  return Number.isFinite(valueNumber) && valueNumber > 0 ? valueNumber : null;
}

export function calculateLiquidityCollapseFeatures(input: {
  openedAt: Date;
  entryLiquidityUsd: number | null;
  points: Array<{ observedAt: Date; liquidityUsd: number }>;
}) {
  const points = [...input.points].sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  const entry = input.entryLiquidityUsd ?? points[0]?.liquidityUsd ?? null;
  if (!entry || !points.length) return {
    entryLiquidityUsd: entry, peakLiquidityUsd: null, exitLiquidityUsd: null, minimumLiquidityUsd: null,
    finalLiquidityChangePercent: null, maximumSingleDropPercent: null, maximumTwoMinuteDropPercent: null,
    secondsTo10PctDrop: null, secondsTo25PctDrop: null, secondsTo50PctDrop: null, timelinePointCount: points.length
  };
  const change = (from: number, to: number) => (to - from) / from * 100;
  let maximumSingleDropPercent = 0;
  let maximumTwoMinuteDropPercent = 0;
  for (let index = 1; index < points.length; index += 1) {
    maximumSingleDropPercent = Math.min(maximumSingleDropPercent, change(points[index - 1].liquidityUsd, points[index].liquidityUsd));
    const current = points[index];
    const prior = [...points.slice(0, index)].reverse().find((point) => current.observedAt.getTime() - point.observedAt.getTime() <= 120_000);
    if (prior) maximumTwoMinuteDropPercent = Math.min(maximumTwoMinuteDropPercent, change(prior.liquidityUsd, current.liquidityUsd));
  }
  const secondsToDrop = (threshold: number) => {
    const point = points.find((row) => change(entry, row.liquidityUsd) <= -threshold);
    return point ? Math.max(0, Math.round((point.observedAt.getTime() - input.openedAt.getTime()) / 1_000)) : null;
  };
  const exit = points.at(-1)!.liquidityUsd;
  return {
    entryLiquidityUsd: entry,
    peakLiquidityUsd: Math.max(...points.map((point) => point.liquidityUsd)),
    exitLiquidityUsd: exit,
    minimumLiquidityUsd: Math.min(...points.map((point) => point.liquidityUsd)),
    finalLiquidityChangePercent: change(entry, exit),
    maximumSingleDropPercent,
    maximumTwoMinuteDropPercent,
    secondsTo10PctDrop: secondsToDrop(10),
    secondsTo25PctDrop: secondsToDrop(25),
    secondsTo50PctDrop: secondsToDrop(50),
    timelinePointCount: points.length
  };
}

async function finalizePosition(position: {
  id: string; tokenAddress: string; tokenSymbol: string | null; status: string; exitReason: string | null;
  pairAddress: string; openedAt: Date; closedAt: Date | null; entryLiquidityUsd: unknown; realizedReturnPct: unknown;
}) {
  const [timeline, ownership] = await Promise.all([
    prisma.$queryRaw<Array<{ observedAt: Date; marketSnapshot: unknown }>>`
      SELECT observed_at AS "observedAt", market_snapshot_json AS "marketSnapshot"
      FROM position_market_timeline WHERE paper_position_id=${position.id}::uuid ORDER BY observed_at
    `,
    prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT creator_address AS "creatorAddress", creator_confidence AS "creatorConfidence",
        top_holder_percent AS "topHolderPercent", top_10_percent AS "top10Percent",
        top_holder_change AS "topHolderChange", top_10_change AS "top10Change",
        common_funder_clusters AS "commonFunderClusters", connected_owner_count AS "connectedOwnerCount",
        signal_confidence AS "signalConfidence", missing_reasons_json AS "missingReasons", observed_at AS "observedAt"
      FROM token_onchain_observations
      WHERE lower(token_address)=lower(${position.tokenAddress}) AND observed_at <= COALESCE(${position.closedAt},now())
      ORDER BY CASE WHEN signal_confidence IN ('HIGH','MEDIUM','LOW') THEN 0 ELSE 1 END, abs(extract(epoch FROM (observed_at-${position.openedAt})))
      LIMIT 1
    `
  ]);
  const points = timeline.flatMap((row) => {
    const liquidityUsd = liquidityFromSnapshot(row.marketSnapshot);
    return liquidityUsd === null ? [] : [{ observedAt: row.observedAt, liquidityUsd }];
  });
  const features = calculateLiquidityCollapseFeatures({
    openedAt: position.openedAt,
    entryLiquidityUsd: position.entryLiquidityUsd === null ? null : Number(position.entryLiquidityUsd),
    points
  });
  const owner = ownership[0] ?? {};
  const closed = !["OPEN", "PARTIALLY_CLOSED"].includes(position.status);
  await prisma.$executeRaw`
    INSERT INTO v5_liquidity_collapse_research (
      paper_position_id, token_address, token_symbol, outcome_status, did_liquidity_collapse,
      final_return_percent, entry_liquidity_usd, peak_liquidity_usd, exit_liquidity_usd,
      minimum_liquidity_usd, final_liquidity_change_percent, maximum_single_drop_percent,
      maximum_two_minute_drop_percent, seconds_to_10pct_drop, seconds_to_25pct_drop,
      seconds_to_50pct_drop, timeline_point_count, creator_address, creator_confidence,
      top_holder_percent, top_10_percent, top_holder_change, top_10_change,
      common_funder_clusters, connected_owner_count, ownership_signal_confidence,
      ownership_missing_reasons, ownership_observed_at, research_version,
      strategy_influence_allowed, finalized_at, updated_at
    ) VALUES (
      ${position.id}::uuid, ${position.tokenAddress}, ${position.tokenSymbol}, ${closed ? "COMPLETED" : "OPEN"},
      ${closed ? position.exitReason === "LIQUIDITY_COLLAPSE" : null}, ${position.realizedReturnPct === null ? null : Number(position.realizedReturnPct)},
      ${features.entryLiquidityUsd}, ${features.peakLiquidityUsd}, ${features.exitLiquidityUsd}, ${features.minimumLiquidityUsd},
      ${features.finalLiquidityChangePercent}, ${features.maximumSingleDropPercent}, ${features.maximumTwoMinuteDropPercent},
      ${features.secondsTo10PctDrop}, ${features.secondsTo25PctDrop}, ${features.secondsTo50PctDrop}, ${features.timelinePointCount},
      ${owner.creatorAddress ?? null}, ${owner.creatorConfidence ?? null}, ${owner.topHolderPercent === null || owner.topHolderPercent === undefined ? null : Number(owner.topHolderPercent)},
      ${owner.top10Percent === null || owner.top10Percent === undefined ? null : Number(owner.top10Percent)},
      ${owner.topHolderChange === null || owner.topHolderChange === undefined ? null : Number(owner.topHolderChange)},
      ${owner.top10Change === null || owner.top10Change === undefined ? null : Number(owner.top10Change)},
      ${owner.commonFunderClusters === null || owner.commonFunderClusters === undefined ? null : Number(owner.commonFunderClusters)},
      ${owner.connectedOwnerCount === null || owner.connectedOwnerCount === undefined ? null : Number(owner.connectedOwnerCount)},
      ${owner.signalConfidence ?? null}, ${JSON.stringify(owner.missingReasons ?? [])}::jsonb, ${owner.observedAt ?? null},
      ${RESEARCH_VERSION}, false, ${closed ? new Date() : null}, now()
    ) ON CONFLICT (paper_position_id) DO UPDATE SET
      outcome_status=EXCLUDED.outcome_status, did_liquidity_collapse=EXCLUDED.did_liquidity_collapse,
      final_return_percent=EXCLUDED.final_return_percent, peak_liquidity_usd=EXCLUDED.peak_liquidity_usd,
      exit_liquidity_usd=EXCLUDED.exit_liquidity_usd, minimum_liquidity_usd=EXCLUDED.minimum_liquidity_usd,
      final_liquidity_change_percent=EXCLUDED.final_liquidity_change_percent,
      maximum_single_drop_percent=EXCLUDED.maximum_single_drop_percent,
      maximum_two_minute_drop_percent=EXCLUDED.maximum_two_minute_drop_percent,
      seconds_to_10pct_drop=EXCLUDED.seconds_to_10pct_drop, seconds_to_25pct_drop=EXCLUDED.seconds_to_25pct_drop,
      seconds_to_50pct_drop=EXCLUDED.seconds_to_50pct_drop, timeline_point_count=EXCLUDED.timeline_point_count,
      creator_address=EXCLUDED.creator_address, creator_confidence=EXCLUDED.creator_confidence,
      top_holder_percent=EXCLUDED.top_holder_percent, top_10_percent=EXCLUDED.top_10_percent,
      common_funder_clusters=EXCLUDED.common_funder_clusters, connected_owner_count=EXCLUDED.connected_owner_count,
      ownership_signal_confidence=EXCLUDED.ownership_signal_confidence,
      ownership_missing_reasons=EXCLUDED.ownership_missing_reasons, ownership_observed_at=EXCLUDED.ownership_observed_at,
      finalized_at=EXCLUDED.finalized_at, updated_at=now()
  `;
}

export const v5LiquidityCollapseResearchService = {
  async refresh() {
    const positions = await prisma.$queryRaw<Array<{
      id: string; tokenAddress: string; tokenSymbol: string | null; status: string; exitReason: string | null;
      pairAddress: string; openedAt: Date; closedAt: Date | null; entryLiquidityUsd: unknown; realizedReturnPct: unknown;
    }>>`
      SELECT id, token_address AS "tokenAddress", token_symbol AS "tokenSymbol", pair_address AS "pairAddress", status,
        exit_reason AS "exitReason", opened_at AS "openedAt", closed_at AS "closedAt",
        entry_liquidity_usd AS "entryLiquidityUsd", realized_return_pct AS "realizedReturnPct"
      FROM paper_positions WHERE strategy_lane='V5' AND opened_at IS NOT NULL ORDER BY opened_at
    `;
    for (const position of positions) await finalizePosition(position);
    const open = positions.filter((position) => ["OPEN", "PARTIALLY_CLOSED"].includes(position.status));
    for (const position of open) {
      const state = await prisma.$queryRaw<Array<{ measured: number; attemptedAt: Date | null }>>`
        SELECT (SELECT count(*)::int FROM token_onchain_observations
          WHERE lower(token_address)=lower(${position.tokenAddress}) AND signal_confidence IN ('HIGH','MEDIUM','LOW')) AS measured,
          ownership_collection_attempted_at AS "attemptedAt"
        FROM v5_liquidity_collapse_research WHERE paper_position_id=${position.id}::uuid
      `;
      if (!state[0]?.measured && !state[0]?.attemptedAt) {
        await prisma.$executeRaw`
          UPDATE v5_liquidity_collapse_research SET ownership_collection_attempted_at=now(), updated_at=now()
          WHERE paper_position_id=${position.id}::uuid
        `;
        await onChainOwnershipRiskService.inspect(position.tokenAddress, position.pairAddress).catch(() => null);
      }
    }
    return { positions: positions.length, open: open.length, researchVersion: RESEARCH_VERSION, strategyInfluenceAllowed: false };
  },

  async summary() {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT count(*)::int total, count(*) FILTER (WHERE outcome_status='COMPLETED')::int completed,
        count(*) FILTER (WHERE did_liquidity_collapse=true)::int collapses,
        round(avg(final_liquidity_change_percent) FILTER (WHERE did_liquidity_collapse=true),2)::float8 AS "averageCollapseLiquidityChangePct",
        round(avg(final_liquidity_change_percent) FILTER (WHERE did_liquidity_collapse=false),2)::float8 AS "averageNormalLiquidityChangePct",
        count(*) FILTER (WHERE ownership_signal_confidence IN ('HIGH','MEDIUM'))::int AS "trustedOwnershipCoverage",
        count(*) FILTER (WHERE creator_address IS NOT NULL)::int AS "creatorCoverage",
        count(*) FILTER (WHERE common_funder_clusters IS NOT NULL)::int AS "fundingCoverage",
        ${RESEARCH_VERSION}::text AS "researchVersion", false AS "strategyInfluenceAllowed"
      FROM v5_liquidity_collapse_research
    `;
    return rows[0];
  }
};
