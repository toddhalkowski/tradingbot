import { prisma } from "../client.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { PairMetricSnapshotLike } from "../../services/sellSignalEngine.js";

type DecimalLike = { toString(): string } | number | null;

type PairMetricSnapshotRow = {
  id: string;
  tokenAddress: string;
  pairAddress: string;
  chainId: string;
  dexId: string | null;
  priceUsd: DecimalLike;
  liquidityUsd: DecimalLike;
  marketCap: DecimalLike;
  fdv: DecimalLike;
  pairCreatedAt: Date | null;
  volume5m: DecimalLike;
  volume1h: DecimalLike;
  volume6h: DecimalLike;
  volume24h: DecimalLike;
  buys5m: number;
  sells5m: number;
  buys1h: number;
  sells1h: number;
  priceChange5m: DecimalLike;
  priceChange1h: DecimalLike;
  priceChange6h: DecimalLike;
  priceChange24h: DecimalLike;
  smartWalletBuys5m: number;
  smartWalletSells5m: number;
  observedAt: Date;
  rawPayloadJson?: unknown;
};

function numberOrNull(value: DecimalLike) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

function numberValue(value: DecimalLike) {
  return numberOrNull(value) ?? 0;
}

export function mapPairMetricSnapshot(row: PairMetricSnapshotRow): PairMetricSnapshotLike & { id: string; observedAt: string } {
  return {
    id: row.id,
    tokenAddress: row.tokenAddress,
    pairAddress: row.pairAddress,
    chainId: row.chainId,
    priceUsd: numberValue(row.priceUsd),
    liquidityUsd: numberOrNull(row.liquidityUsd),
    marketCap: numberOrNull(row.marketCap),
    fdv: numberOrNull(row.fdv),
    volume5m: numberValue(row.volume5m),
    volume1h: numberValue(row.volume1h),
    volume24h: numberValue(row.volume24h),
    buys5m: row.buys5m,
    sells5m: row.sells5m,
    buys1h: row.buys1h,
    sells1h: row.sells1h,
    priceChange5m: numberValue(row.priceChange5m),
    priceChange1h: numberValue(row.priceChange1h),
    smartWalletBuys5m: row.smartWalletBuys5m,
    smartWalletSells5m: row.smartWalletSells5m,
    observedAt: row.observedAt.toISOString()
  };
}

const selectSnapshot = `
  id,
  token_address AS "tokenAddress",
  pair_address AS "pairAddress",
  chain_id AS "chainId",
  dex_id AS "dexId",
  price_usd AS "priceUsd",
  liquidity_usd AS "liquidityUsd",
  market_cap AS "marketCap",
  fdv,
  pair_created_at AS "pairCreatedAt",
  volume_5m AS "volume5m",
  volume_1h AS "volume1h",
  volume_6h AS "volume6h",
  volume_24h AS "volume24h",
  buys_5m AS "buys5m",
  sells_5m AS "sells5m",
  buys_1h AS "buys1h",
  sells_1h AS "sells1h",
  price_change_5m AS "priceChange5m",
  price_change_1h AS "priceChange1h",
  price_change_6h AS "priceChange6h",
  price_change_24h AS "priceChange24h",
  smart_wallet_buys_5m AS "smartWalletBuys5m",
  smart_wallet_sells_5m AS "smartWalletSells5m",
  observed_at AS "observedAt",
  raw_payload_json AS "rawPayloadJson"
`;

export const pairMetricSnapshotRepository = {
  async createFromPair(pair: NormalizedDexPair, smartWalletCounts = { buys5m: 0, sells5m: 0 }) {
    if (!pair.priceUsd) return null;

    const rows = await prisma.$queryRaw<PairMetricSnapshotRow[]>`
      INSERT INTO pair_metric_snapshots (
        token_address, pair_address, chain_id, dex_id, price_usd, liquidity_usd, market_cap, fdv,
        pair_created_at, volume_5m, volume_1h, volume_6h, volume_24h, buys_5m, sells_5m, buys_1h, sells_1h,
        price_change_5m, price_change_1h, price_change_6h, price_change_24h,
        smart_wallet_buys_5m, smart_wallet_sells_5m, raw_payload_json
      )
      VALUES (
        ${pair.tokenAddress}, ${pair.pairAddress}, ${pair.chainId}, ${pair.dexId ?? null}, ${pair.priceUsd}, ${pair.liquidityUsd},
        ${pair.marketCap}, ${pair.fdv}, ${pair.pairCreatedAt}, ${pair.volume5m}, ${pair.volume1h}, ${pair.volume6h}, ${pair.volume24h},
        ${pair.buys5m}, ${pair.sells5m}, ${pair.buys1h}, ${pair.sells1h},
        ${pair.priceChange5m}, ${pair.priceChange1h}, ${pair.priceChange6h}, ${pair.priceChange24h},
        ${smartWalletCounts.buys5m}, ${smartWalletCounts.sells5m},
        ${JSON.stringify(pair.rawPayload)}::jsonb
      )
      RETURNING
        id, token_address AS "tokenAddress", pair_address AS "pairAddress", chain_id AS "chainId", dex_id AS "dexId",
        price_usd AS "priceUsd", liquidity_usd AS "liquidityUsd", market_cap AS "marketCap", fdv,
        pair_created_at AS "pairCreatedAt", volume_5m AS "volume5m", volume_1h AS "volume1h",
        volume_6h AS "volume6h", volume_24h AS "volume24h",
        buys_5m AS "buys5m", sells_5m AS "sells5m", buys_1h AS "buys1h", sells_1h AS "sells1h",
        price_change_5m AS "priceChange5m", price_change_1h AS "priceChange1h",
        price_change_6h AS "priceChange6h", price_change_24h AS "priceChange24h",
        smart_wallet_buys_5m AS "smartWalletBuys5m", smart_wallet_sells_5m AS "smartWalletSells5m",
        observed_at AS "observedAt", raw_payload_json AS "rawPayloadJson"
    `;
    return mapPairMetricSnapshot(rows[0]);
  },

  async latestForPair(pairAddress: string) {
    const rows = await prisma.$queryRawUnsafe<PairMetricSnapshotRow[]>(
      `SELECT ${selectSnapshot}
       FROM pair_metric_snapshots
       WHERE lower(pair_address) = lower($1)
       ORDER BY observed_at DESC
       LIMIT 1`,
      pairAddress
    );
    return rows[0] ? mapPairMetricSnapshot(rows[0]) : null;
  },

  async latestForTokenOrPair(input: { tokenAddress?: string; pairAddress?: string }) {
    const rows = await prisma.$queryRawUnsafe<PairMetricSnapshotRow[]>(
      `SELECT ${selectSnapshot}
       FROM pair_metric_snapshots
       WHERE ($1::text IS NOT NULL AND lower(token_address) = lower($1::text))
          OR ($2::text IS NOT NULL AND lower(pair_address) = lower($2::text))
       ORDER BY observed_at DESC
       LIMIT 1`,
      input.tokenAddress ?? null,
      input.pairAddress ?? null
    );
    return rows[0] ? mapPairMetricSnapshot(rows[0]) : null;
  },

  async listForPosition(tokenAddress: string, pairAddress: string, limit = 500) {
    const rows = await prisma.$queryRawUnsafe<PairMetricSnapshotRow[]>(
      `SELECT ${selectSnapshot}
       FROM pair_metric_snapshots
       WHERE lower(token_address) = lower($1)
          OR lower(pair_address) = lower($2)
       ORDER BY observed_at ASC
       LIMIT $3`,
      tokenAddress,
      pairAddress,
      limit
    );
    return rows.map(mapPairMetricSnapshot);
  }
};
