import { prisma } from "../src/db/client.js";

const positions = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT p.id, p.token_symbol AS "tokenSymbol", p.token_address AS "tokenAddress",
    p.initial_position_size_usd::float8 AS "sizeUsd", p.realized_pnl_usd::float8 AS "pnlUsd",
    p.realized_return_pct::float8 AS "returnPct", p.entry_liquidity_usd::float8 AS "entryLiquidityUsd",
    p.current_liquidity_usd::float8 AS "exitLiquidityUsd", p.max_gain_percent::float8 AS "maxGainPct",
    p.opened_at AS "openedAt", p.closed_at AS "closedAt", p.exit_reason AS "exitReason",
    (SELECT count(*)::int FROM position_market_timeline t WHERE t.paper_position_id=p.id) AS "timelinePoints",
    (SELECT count(*)::int FROM token_onchain_observations o
      WHERE lower(o.token_address)=lower(p.token_address) AND o.observed_at <= p.closed_at) AS "ownershipObservations"
  FROM paper_positions p
  WHERE p.strategy_lane='V5' ORDER BY p.opened_at
`;

const ownership = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  SELECT p.id AS "positionId", p.token_symbol AS "tokenSymbol", o.observed_at AS "observedAt",
    o.creator_address AS "creatorAddress", o.creator_method AS "creatorMethod",
    o.creator_confidence AS "creatorConfidence", o.top_holder_percent::float8 AS "topHolderPercent",
    o.top_10_percent::float8 AS "top10Percent", o.top_holder_change::float8 AS "topHolderChange",
    o.top_10_change::float8 AS "top10Change", o.common_funder_clusters AS "commonFunderClusters",
    o.connected_owner_count AS "connectedOwnerCount", o.signal_confidence AS "signalConfidence",
    o.missing_reasons_json AS "missingReasons", o.raw_json AS "raw"
  FROM paper_positions p JOIN token_onchain_observations o
    ON lower(o.token_address)=lower(p.token_address)
  WHERE p.strategy_lane='V5' AND o.observed_at BETWEEN p.opened_at - interval '30 minutes' AND p.closed_at
  ORDER BY p.opened_at,o.observed_at
`;

const liquidity = await prisma.$queryRaw<Array<Record<string, unknown>>>`
  WITH points AS (
    SELECT p.id, p.token_symbol, p.opened_at, t.observed_at,
      COALESCE(
        NULLIF(t.market_snapshot_json->'pair'->>'liquidityUsd','')::numeric,
        NULLIF(t.market_snapshot_json->'market'->>'liquidityUsd','')::numeric,
        NULLIF(t.market_snapshot_json->>'liquidityUsd','')::numeric
      ) liquidity
    FROM paper_positions p JOIN position_market_timeline t ON t.paper_position_id=p.id
    WHERE p.strategy_lane='V5'
  )
  SELECT id AS "positionId", token_symbol AS "tokenSymbol", count(*)::int points,
    min(liquidity)::float8 AS "minimumLiquidityUsd", max(liquidity)::float8 AS "maximumLiquidityUsd",
    (array_agg(liquidity ORDER BY observed_at) FILTER (WHERE liquidity IS NOT NULL))[1]::float8 AS "firstLiquidityUsd",
    (array_agg(liquidity ORDER BY observed_at DESC) FILTER (WHERE liquidity IS NOT NULL))[1]::float8 AS "lastLiquidityUsd"
  FROM points GROUP BY id,token_symbol ORDER BY min(opened_at)
`;

console.log(JSON.stringify({ positions, ownership, liquidity }, null, 2));
await prisma.$disconnect();
