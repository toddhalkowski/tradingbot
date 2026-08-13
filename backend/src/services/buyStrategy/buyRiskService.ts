import { prisma } from "../../db/client.js";
import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { dexScreenerClient } from "../../integrations/dexScreener/dexScreenerClient.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { normalizeDexPair } from "../../integrations/dexScreener/dexScreenerNormalizer.js";
import { solanaTrackerClient } from "../../integrations/solanaTracker/solanaTrackerClient.js";
import type { SolanaTrackerTokenRisk } from "../../integrations/solanaTracker/solanaTrackerTypes.js";
import { logger } from "../../utils/logger.js";
import type { BuyRiskState } from "./types.js";
import { onChainOwnershipRiskService } from "./onChainOwnershipRiskService.js";
import { env } from "../../config/env.js";

type RiskRow = {
  openPositionCount: number;
  openTokenCount: number;
  buysToday: number;
  recentSellCount: number;
  recentStopLossCount6h: number;
  recentLossCount24h: number;
  collapsedPairCount: number;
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
const unknownOwnershipRisk = {
  creatorAddress: null,
  creatorHoldingPercent: null,
  creatorRisk: "UNKNOWN" as const,
  connectedWalletCount: null,
  connectedWalletPercent: null,
  connectedWalletRisk: "UNKNOWN" as const
};

let ownershipValidationCache: {
  expiresAt: number;
  value: { sampleSize: number; accuracyPercent: number | null; approved: boolean; status: "VALIDATED" | "INSUFFICIENT_SAMPLE" | "ACCURACY_TOO_LOW" | "RECORD_ONLY" };
} | null = null;

async function getOwnershipValidationStatus() {
  if (ownershipValidationCache && ownershipValidationCache.expiresAt > Date.now()) return ownershipValidationCache.value;
  const rows = await prisma.$queryRaw<Array<{ sampleSize: number; matches: number }>>`
    SELECT COUNT(*) FILTER (WHERE is_match IS NOT NULL)::int AS "sampleSize",
      COUNT(*) FILTER (WHERE is_match = true)::int AS matches
    FROM helius_signal_validations
    WHERE upper(signal_type) SIMILAR TO '%(OWNERSHIP|CREATOR|HOLDER|CONNECTED)%'
  `;
  const sampleSize = rows[0]?.sampleSize ?? 0;
  const accuracyPercent = sampleSize > 0 ? (rows[0]?.matches ?? 0) / sampleSize * 100 : null;
  const approved = !env.onChainIntelligenceRecordOnly && sampleSize >= 50 && (accuracyPercent ?? 0) >= 90;
  const status = env.onChainIntelligenceRecordOnly ? "RECORD_ONLY" as const
    : sampleSize < 50 ? "INSUFFICIENT_SAMPLE" as const
      : (accuracyPercent ?? 0) < 90 ? "ACCURACY_TOO_LOW" as const : "VALIDATED" as const;
  const value = { sampleSize, accuracyPercent, approved, status };
  ownershipValidationCache = { expiresAt: Date.now() + 5 * 60_000, value };
  return value;
}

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
      solanaTrackerTopHolderPercent: null,
      ...unknownOwnershipRisk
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
      solanaTrackerTopHolderPercent: cached.risk?.topHolderPercent ?? null,
      creatorAddress: cached.risk?.creatorAddress ?? null,
      creatorHoldingPercent: cached.risk?.creatorHoldingPercent ?? null,
      creatorRisk: cached.risk?.creatorRisk ?? "UNKNOWN",
      connectedWalletCount: cached.risk?.connectedWalletCount ?? null,
      connectedWalletPercent: cached.risk?.connectedWalletPercent ?? null,
      connectedWalletRisk: cached.risk?.connectedWalletRisk ?? "UNKNOWN"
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
      solanaTrackerTopHolderPercent: risk.topHolderPercent,
      creatorAddress: risk.creatorAddress,
      creatorHoldingPercent: risk.creatorHoldingPercent,
      creatorRisk: risk.creatorRisk,
      connectedWalletCount: risk.connectedWalletCount,
      connectedWalletPercent: risk.connectedWalletPercent,
      connectedWalletRisk: risk.connectedWalletRisk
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
      solanaTrackerTopHolderPercent: null,
      ...unknownOwnershipRisk
    };
  }
}

export const buyRiskService = {
  async getRiskState(
    pair: NormalizedDexPair,
    config: BuyStrategyConfig,
    allowPaidOnChain = false
  ): Promise<BuyRiskState> {
    const tokenAddress = pair.tokenAddress;
    const rows = await prisma.$queryRaw<RiskRow[]>`
      SELECT
        (SELECT COUNT(*)::int FROM paper_positions
          WHERE paper_account_id IS NOT NULL
          AND strategy_lane = 'V3'
          AND status IN ('OPEN', 'PARTIALLY_CLOSED')
        ) AS "openPositionCount",
        (SELECT COUNT(*)::int FROM paper_positions
          WHERE paper_account_id IS NOT NULL
          AND status IN ('OPEN', 'PARTIALLY_CLOSED')
          AND lower(token_address) = lower(${tokenAddress})
        ) AS "openTokenCount",
        (SELECT COUNT(*)::int FROM paper_orders po
          JOIN paper_positions pp ON pp.id = po.position_id
          WHERE po.side = 'BUY'
          AND po.status = 'FILLED'
          AND pp.strategy_lane = 'V3'
          AND po.created_at >= date_trunc('day', now())
        ) AS "buysToday",
        (SELECT COUNT(*)::int FROM paper_positions
          WHERE lower(token_address) = lower(${tokenAddress})
          AND paper_account_id IS NOT NULL
          AND strategy_lane = 'V3'
          AND status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
          AND COALESCE(closed_at, exit_ts, updated_at) >= now() - make_interval(mins => ${config.tokenRebuyCooldownMinutes}::int)
        ) AS "recentSellCount",
        (SELECT COUNT(*)::int FROM paper_positions
          WHERE lower(token_address) = lower(${tokenAddress})
          AND paper_account_id IS NOT NULL
          AND strategy_lane = 'V3'
          AND exit_reason = 'STOP_LOSS'
          AND COALESCE(closed_at, exit_ts, updated_at) >= now() - interval '6 hours'
        ) AS "recentStopLossCount6h",
        (SELECT COUNT(*)::int FROM paper_positions
          WHERE lower(token_address) = lower(${tokenAddress})
          AND paper_account_id IS NOT NULL
          AND strategy_lane = 'V3'
          AND realized_pnl_usd < 0
          AND status NOT IN ('OPEN', 'PARTIALLY_CLOSED')
          AND COALESCE(closed_at, exit_ts, updated_at) >= now() - interval '24 hours'
        ) AS "recentLossCount24h",
        (SELECT COUNT(*)::int FROM paper_positions
          WHERE lower(pair_address) = lower(${pair.pairAddress})
          AND paper_account_id IS NOT NULL
          AND (
            exit_reason = 'LIQUIDITY_COLLAPSE'
            OR (
              exit_reason = 'V5_ADAPTIVE_EXIT'
              AND entry_liquidity_usd > 0
              AND current_liquidity_usd <= entry_liquidity_usd * 0.6
            )
          )
        ) AS "collapsedPairCount",
        (SELECT COUNT(*)::int FROM buy_signals
          WHERE lower(token_address) = lower(${tokenAddress})
          AND recommendation IN ('REJECTED_RISK', 'DO_NOT_BUY')
          AND created_at >= now() - make_interval(mins => ${config.failedSignalCooldownMinutes}::int)
        ) AS "failedSignalCount",
        (SELECT COALESCE(SUM(remaining_position_size_usd), 0)
          FROM paper_positions
          WHERE paper_account_id IS NOT NULL
          AND strategy_lane = 'V3'
          AND status IN ('OPEN', 'PARTIALLY_CLOSED')
        ) AS "portfolioExposureUsd"
    `;
    const row = rows[0];
    const rebuyBlockReason =
      (row?.collapsedPairCount ?? 0) > 0 ? "LIQUIDITY_COLLAPSE_PAIR" as const
        : (row?.recentLossCount24h ?? 0) >= 2 ? "TWO_LOSSES_24H" as const
          : (row?.recentStopLossCount6h ?? 0) > 0 ? "STOP_LOSS_6H" as const
            : (row?.recentSellCount ?? 0) > 0 ? "RECENT_SELL" as const
              : null;
    const shouldInspectOwnership = allowPaidOnChain;
    const [duplicateIdentity, paidRisk] = await Promise.all([
      checkDuplicateIdentityRisk(pair),
      shouldInspectOwnership
        ? checkSolanaTrackerRisk(tokenAddress)
        : Promise.resolve({
            solanaTrackerRiskEnabled: solanaTrackerClient.isEnabled(),
            solanaTrackerRiskScore: null,
            solanaTrackerRugged: null,
            solanaTrackerRiskReasons: [],
            solanaTrackerHolderCount: null,
            solanaTrackerTopHolderPercent: null,
            ...unknownOwnershipRisk
          })
    ]);
    const fallbackRisk = shouldInspectOwnership &&
      (paidRisk.creatorRisk === "UNKNOWN" || paidRisk.connectedWalletRisk === "UNKNOWN" || paidRisk.solanaTrackerTopHolderPercent === null)
      ? await onChainOwnershipRiskService.inspect(tokenAddress, pair.pairAddress)
      : null;
    const combinedRisk = fallbackRisk ? {
      ...paidRisk,
      solanaTrackerRiskScore: paidRisk.solanaTrackerRiskScore ?? fallbackRisk.riskScore,
      solanaTrackerRiskReasons: paidRisk.solanaTrackerRiskReasons.length
        ? paidRisk.solanaTrackerRiskReasons : fallbackRisk.risks,
      solanaTrackerTopHolderPercent: paidRisk.solanaTrackerTopHolderPercent ?? fallbackRisk.topHolderPercent,
      creatorAddress: paidRisk.creatorAddress ?? fallbackRisk.creatorAddress,
      creatorHoldingPercent: paidRisk.creatorHoldingPercent ?? fallbackRisk.creatorHoldingPercent,
      creatorRisk: paidRisk.creatorRisk === "UNKNOWN" ? fallbackRisk.creatorRisk : paidRisk.creatorRisk,
      connectedWalletCount: paidRisk.connectedWalletCount ?? fallbackRisk.connectedWalletCount,
      connectedWalletPercent: paidRisk.connectedWalletPercent ?? fallbackRisk.connectedWalletPercent,
      connectedWalletRisk: paidRisk.connectedWalletRisk === "UNKNOWN"
        ? fallbackRisk.connectedWalletRisk : paidRisk.connectedWalletRisk
    } : paidRisk;
    const ownershipValidation = await getOwnershipValidationStatus();
    const fallbackRaw = fallbackRisk?.raw && typeof fallbackRisk.raw === "object"
      ? fallbackRisk.raw as Record<string, unknown> : {};
    const observationalOwnershipRisk = fallbackRisk ? {
      source: "helius_record_only" as const,
      topHolderPercent: fallbackRisk.topHolderPercent,
      creatorAddress: fallbackRisk.creatorAddress,
      creatorHoldingPercent: fallbackRisk.creatorHoldingPercent,
      creatorRisk: fallbackRisk.creatorRisk,
      connectedWalletCount: fallbackRisk.connectedWalletCount,
      connectedWalletPercent: fallbackRisk.connectedWalletPercent,
      connectedWalletRisk: fallbackRisk.connectedWalletRisk,
      top10Percent: typeof fallbackRaw.top10Percent === "number" ? fallbackRaw.top10Percent : null,
      creatorMethod: String(fallbackRaw.creatorMethod ?? "unavailable"),
      creatorConfidence: String(fallbackRaw.creatorConfidence ?? "LOW"),
      commonFunderClusters: Number(fallbackRaw.commonFunderClusters ?? 0),
      liquiditySupplierAddress: typeof fallbackRaw.liquiditySupplierAddress === "string"
        ? fallbackRaw.liquiditySupplierAddress : null,
      liquiditySupplierConfidence: String(fallbackRaw.liquiditySupplierConfidence ?? "UNAVAILABLE"),
      lpTokenOwnership: fallbackRaw.lpTokenOwnership ?? null,
      lpLockStatus: typeof fallbackRaw.lpLockStatus === "string" ? fallbackRaw.lpLockStatus : null,
      lpBurnStatus: typeof fallbackRaw.lpBurnStatus === "string" ? fallbackRaw.lpBurnStatus : null,
      singleAddressCanRemoveLiquidity: typeof fallbackRaw.singleAddressCanRemoveLiquidity === "boolean"
        ? fallbackRaw.singleAddressCanRemoveLiquidity : null,
      poolMigrationAuthority: typeof fallbackRaw.poolMigrationAuthority === "string"
        ? fallbackRaw.poolMigrationAuthority : null,
      creatorHoldingChangePercent: typeof fallbackRaw.creatorHoldingChangePercent === "number"
        ? fallbackRaw.creatorHoldingChangePercent : null,
      creatorSellingObserved: typeof fallbackRaw.creatorSellingObserved === "boolean"
        ? fallbackRaw.creatorSellingObserved : null,
      signalConfidence: String(fallbackRaw.signalConfidence ?? "LOW"),
      strategyInfluenceAllowed: ownershipValidation.approved,
      validationSampleSize: ownershipValidation.sampleSize,
      validationAccuracyPercent: ownershipValidation.accuracyPercent,
      validationStatus: ownershipValidation.status,
      missingReasons: Array.isArray(fallbackRaw.missingReasons) ? fallbackRaw.missingReasons.map(String) : [],
      risks: fallbackRisk.risks
    } : null;
    // Preserve the frozen V3/V4 experiment: Helius observations are persisted,
    // but cannot change current entry decisions until a future strategy opts in.
    const decisionRisk = fallbackRisk && !ownershipValidation.approved ? paidRisk : combinedRisk;
    return {
      hasOpenPosition: (row?.openTokenCount ?? 0) > 0,
      openPositionCount: row?.openPositionCount ?? 0,
      buysToday: row?.buysToday ?? 0,
      recentSellCooldownActive: rebuyBlockReason !== null,
      rebuyBlockReason,
      recentLossCount24h: row?.recentLossCount24h ?? 0,
      failedSignalCooldownActive: (row?.failedSignalCount ?? 0) > 0,
      dailyLossUsd: 0,
      portfolioExposureUsd: toNumber(row?.portfolioExposureUsd),
      ...duplicateIdentity,
      ...decisionRisk,
      observationalOwnershipRisk
    };
  }
};
