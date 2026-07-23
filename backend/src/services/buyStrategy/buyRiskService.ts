import { prisma } from "../../db/client.js";
import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { dexScreenerClient } from "../../integrations/dexScreener/dexScreenerClient.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { normalizeDexPair } from "../../integrations/dexScreener/dexScreenerNormalizer.js";
import { solanaTrackerClient } from "../../integrations/solanaTracker/solanaTrackerClient.js";
import type { SolanaTrackerTokenRisk } from "../../integrations/solanaTracker/solanaTrackerTypes.js";
import { logger } from "../../utils/logger.js";
import type { BuyRiskState } from "./types.js";

type RiskRow = {
  openPositionCount: number;
  openTokenCount: number;
  buysToday: number;
  recentSellCount: number;
  failedSignalCount: number;
  portfolioExposureUsd: { toString(): string } | number | null;
};

type DuplicateIdentityRow = {
  tokenAddress: string;
  name: string;
  symbol: string;
  pairAddress: string;
  marketCap: { toString(): string } | number | null;
  fdv: { toString(): string } | number | null;
  liquidityUsd: { toString(): string } | number | null;
  volume24h: { toString(): string } | number | null;
  pairCreatedAt: Date | null;
};

const liveIdentityCache = new Map<string, { expiresAt: number; rows: DuplicateIdentityRow[] }>();
const LIVE_IDENTITY_CACHE_MS = 5 * 60_000;
const solanaTrackerRiskCache = new Map<string, { expiresAt: number; risk: SolanaTrackerTokenRisk | null }>();
const SOLANA_TRACKER_RISK_CACHE_MS = 10 * 60_000;

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return 0;
  return Number(value.toString());
}

function toDuplicateRow(pair: NormalizedDexPair): DuplicateIdentityRow {
  return {
    tokenAddress: pair.tokenAddress,
    name: pair.tokenName,
    symbol: pair.tokenSymbol,
    pairAddress: pair.pairAddress,
    marketCap: pair.marketCap,
    fdv: pair.fdv,
    liquidityUsd: pair.liquidityUsd,
    volume24h: pair.volume24h,
    pairCreatedAt: pair.pairCreatedAt
  };
}

function marketValue(pair: Pick<NormalizedDexPair, "marketCap" | "fdv">) {
  return pair.marketCap ?? pair.fdv ?? 0;
}

function warrantsPaidRiskCheck(pair: NormalizedDexPair, config: BuyStrategyConfig) {
  const marketCap = marketValue(pair);
  const ageMinutes = pair.pairCreatedAt
    ? Math.max(0, (Date.now() - pair.pairCreatedAt.getTime()) / 60_000)
    : null;
  const transactions5m = pair.buys5m + pair.sells5m;

  return pair.chainId === "solana" &&
    Boolean(pair.priceUsd && pair.pairAddress && pair.tokenAddress) &&
    (pair.liquidityUsd ?? 0) >= config.minLiquidityUsd &&
    pair.volume5m !== null && pair.volume5m !== undefined &&
    pair.volume1h !== null && pair.volume1h !== undefined &&
    transactions5m >= config.min5mTxns &&
    marketCap >= config.minMarketCapUsd &&
    marketCap <= config.absoluteMaxMarketCapUsd &&
    (ageMinutes === null || (
      ageMinutes >= config.minPairAgeMinutes &&
      ageMinutes <= config.maxPairAgeHours * 60
    ));
}

function isOlderAndStronger(row: DuplicateIdentityRow, pair: NormalizedDexPair) {
  const currentMarketCap = marketValue(pair);
  const currentLiquidity = pair.liquidityUsd ?? 0;
  const currentVolume24h = pair.volume24h ?? 0;
  const duplicateMarketCap = toNumber(row.marketCap) || toNumber(row.fdv);
  const duplicateLiquidity = toNumber(row.liquidityUsd);
  const duplicateVolume24h = toNumber(row.volume24h);
  const duplicateIsOlder =
    Boolean(row.pairCreatedAt && pair.pairCreatedAt && row.pairCreatedAt.getTime() < pair.pairCreatedAt.getTime());

  return (
    duplicateIsOlder &&
    (
      (currentMarketCap > 0 && duplicateMarketCap >= currentMarketCap * 1.35) ||
      (currentLiquidity > 0 && duplicateLiquidity >= currentLiquidity * 1.35) ||
      (currentVolume24h > 0 && duplicateVolume24h >= currentVolume24h * 1.35)
    )
  );
}

async function findLiveDuplicateIdentities(pair: NormalizedDexPair) {
  const symbol = pair.tokenSymbol.trim().toLowerCase();
  const name = pair.tokenName.trim().toLowerCase();
  const query = symbol || name;
  if (!query) return [] as DuplicateIdentityRow[];

  const cacheKey = `${pair.chainId}:${query}`;
  const cached = liveIdentityCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.rows.filter((row) => row.tokenAddress.toLowerCase() !== pair.tokenAddress.toLowerCase());
  }

  try {
    const pairs = await dexScreenerClient.searchPairs(`${query} solana`);
    const rows = pairs
      .filter((item) => item.chainId === pair.chainId)
      .map(normalizeDexPair)
      .filter((item) => item.tokenAddress.toLowerCase() !== pair.tokenAddress.toLowerCase())
      .filter((item) => item.tokenSymbol.trim().toLowerCase() === symbol || item.tokenName.trim().toLowerCase() === name)
      .map(toDuplicateRow);

    liveIdentityCache.set(cacheKey, { expiresAt: Date.now() + LIVE_IDENTITY_CACHE_MS, rows });
    return rows;
  } catch (error) {
    logger.warn("[DUPLICATE_IDENTITY_SEARCH_FAILED]", {
      token: pair.tokenSymbol,
      tokenAddress: pair.tokenAddress,
      error: error instanceof Error ? error.message : "Unknown DEX search error"
    });
    return [] as DuplicateIdentityRow[];
  }
}

async function checkDuplicateIdentityRisk(pair: NormalizedDexPair) {
  const symbol = pair.tokenSymbol.trim().toLowerCase();
  const name = pair.tokenName.trim().toLowerCase();
  if (!symbol && !name) {
    return { duplicateIdentityRisk: false, duplicateIdentityReason: null, duplicateIdentityCount: 0 };
  }

  const dbRows = await prisma.$queryRaw<DuplicateIdentityRow[]>`
    SELECT
      t.token_address AS "tokenAddress",
      t.name,
      t.symbol,
      dp.pair_address AS "pairAddress",
      dp.market_cap AS "marketCap",
      dp.fdv,
      dp.liquidity_usd AS "liquidityUsd",
      dp.volume_24h AS "volume24h",
      dp.pair_created_at AS "pairCreatedAt"
    FROM tokens t
    JOIN dex_pairs dp ON dp.token_id = t.id
    WHERE t.chain_id = ${pair.chainId}
      AND lower(t.token_address) <> lower(${pair.tokenAddress})
      AND (
        (${symbol} <> '' AND lower(t.symbol) = ${symbol})
        OR (${name} <> '' AND lower(t.name) = ${name})
      )
    ORDER BY COALESCE(dp.market_cap, dp.fdv, 0) DESC, COALESCE(dp.liquidity_usd, 0) DESC, dp.updated_at DESC
    LIMIT 10
  `;

  const liveRows = await findLiveDuplicateIdentities(pair);
  const rows = [...dbRows, ...liveRows].filter((row, index, all) => (
    all.findIndex((item) => item.pairAddress.toLowerCase() === row.pairAddress.toLowerCase()) === index
  ));
  const strongestOlderDuplicate = rows.find((row) => isOlderAndStronger(row, pair));
  if (!strongestOlderDuplicate) {
    return { duplicateIdentityRisk: false, duplicateIdentityReason: null, duplicateIdentityCount: rows.length };
  }

  const duplicateMarketCap = toNumber(strongestOlderDuplicate.marketCap) || toNumber(strongestOlderDuplicate.fdv);
  const currentMarketCap = marketValue(pair);
  const reason = [
    `Duplicate token identity risk: another $${strongestOlderDuplicate.symbol} pair was created earlier`,
    `and is stronger by market/liquidity data`,
    `(current market cap $${Math.round(currentMarketCap).toLocaleString("en-US")}, older pair market cap $${Math.round(duplicateMarketCap).toLocaleString("en-US")}).`,
    "Treating this as a possible clone/rug risk."
  ].join(" ");

  return {
    duplicateIdentityRisk: true,
    duplicateIdentityReason: reason,
    duplicateIdentityCount: rows.length
  };
}

async function checkSolanaTrackerRisk(tokenAddress: string) {
  if (!solanaTrackerClient.isEnabled()) {
    return {
      solanaTrackerRiskEnabled: false,
      solanaTrackerRiskScore: null,
      solanaTrackerRugged: null,
      solanaTrackerRiskReasons: [],
      solanaTrackerHolderCount: null,
      solanaTrackerTopHolderPercent: null
    };
  }

  const cacheKey = tokenAddress.toLowerCase();
  const cached = solanaTrackerRiskCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      solanaTrackerRiskEnabled: true,
      solanaTrackerRiskScore: cached.risk?.riskScore ?? null,
      solanaTrackerRugged: cached.risk?.rugged ?? null,
      solanaTrackerRiskReasons: cached.risk?.risks ?? [],
      solanaTrackerHolderCount: cached.risk?.holderCount ?? null,
      solanaTrackerTopHolderPercent: cached.risk?.topHolderPercent ?? null
    };
  }

  try {
    const risk = await solanaTrackerClient.getTokenRisk(tokenAddress);
    solanaTrackerRiskCache.set(cacheKey, { expiresAt: Date.now() + SOLANA_TRACKER_RISK_CACHE_MS, risk });
    return {
      solanaTrackerRiskEnabled: true,
      solanaTrackerRiskScore: risk.riskScore,
      solanaTrackerRugged: risk.rugged,
      solanaTrackerRiskReasons: risk.risks,
      solanaTrackerHolderCount: risk.holderCount,
      solanaTrackerTopHolderPercent: risk.topHolderPercent
    };
  } catch (error) {
    logger.warn("[SOLANA_TRACKER_RISK_CHECK_FAILED]", {
      tokenAddress,
      error: error instanceof Error ? error.message : "Unknown SolanaTracker risk error"
    });
    solanaTrackerRiskCache.set(cacheKey, { expiresAt: Date.now() + 60_000, risk: null });
    return {
      solanaTrackerRiskEnabled: true,
      solanaTrackerRiskScore: null,
      solanaTrackerRugged: null,
      solanaTrackerRiskReasons: [],
      solanaTrackerHolderCount: null,
      solanaTrackerTopHolderPercent: null
    };
  }
}

export const buyRiskService = {
  async getRiskState(pair: NormalizedDexPair, config: BuyStrategyConfig): Promise<BuyRiskState> {
    const tokenAddress = pair.tokenAddress;
    const rows = await prisma.$queryRaw<RiskRow[]>`
      SELECT
        (SELECT COUNT(*)::int FROM paper_trades WHERE status = 'OPEN') AS "openPositionCount",
        (SELECT COUNT(*)::int FROM paper_trades WHERE status = 'OPEN' AND lower(token_address) = lower(${tokenAddress})) AS "openTokenCount",
        (SELECT COUNT(*)::int FROM paper_trades WHERE entry_time >= date_trunc('day', now())) AS "buysToday",
        (SELECT COUNT(*)::int FROM paper_trades
          WHERE lower(token_address) = lower(${tokenAddress})
          AND status <> 'OPEN'
          AND COALESCE(exited_at, updated_at, created_at) >= now() - make_interval(mins => ${config.tokenRebuyCooldownMinutes}::int)
        ) AS "recentSellCount",
        (SELECT COUNT(*)::int FROM buy_signals
          WHERE lower(token_address) = lower(${tokenAddress})
          AND recommendation IN ('REJECTED_RISK', 'DO_NOT_BUY')
          AND created_at >= now() - make_interval(mins => ${config.failedSignalCooldownMinutes}::int)
        ) AS "failedSignalCount",
        (SELECT COALESCE(SUM(position_size_usd), 0) FROM paper_trades WHERE status = 'OPEN') AS "portfolioExposureUsd"
    `;
    const row = rows[0];
    const [duplicateIdentity, solanaTrackerRisk] = await Promise.all([
      checkDuplicateIdentityRisk(pair),
      warrantsPaidRiskCheck(pair, config)
        ? checkSolanaTrackerRisk(tokenAddress)
        : Promise.resolve({
            solanaTrackerRiskEnabled: solanaTrackerClient.isEnabled(),
            solanaTrackerRiskScore: null,
            solanaTrackerRugged: null,
            solanaTrackerRiskReasons: [],
            solanaTrackerHolderCount: null,
            solanaTrackerTopHolderPercent: null
          })
    ]);
    return {
      hasOpenPosition: (row?.openTokenCount ?? 0) > 0,
      openPositionCount: row?.openPositionCount ?? 0,
      buysToday: row?.buysToday ?? 0,
      recentSellCooldownActive: (row?.recentSellCount ?? 0) > 0,
      failedSignalCooldownActive: (row?.failedSignalCount ?? 0) > 0,
      dailyLossUsd: 0,
      portfolioExposureUsd: toNumber(row?.portfolioExposureUsd),
      ...duplicateIdentity,
      ...solanaTrackerRisk
    };
  }
};
