import { prisma } from "../../db/client.js";
import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { trackedWalletRepository } from "../../db/repositories/trackedWalletRepository.js";
import { solanaTrackerClient } from "../../integrations/solanaTracker/solanaTrackerClient.js";
import type { SolanaTrackerWalletCandidate } from "../../integrations/solanaTracker/solanaTrackerTypes.js";
import { logger } from "../../utils/logger.js";
import type { SmartWalletConfirmation } from "./types.js";

type SmartWalletRow = {
  buys15m: number;
  buys30m: number;
  buys2h: number;
  sells30m: number;
  sells2h: number;
  netFlowUsd: { toString(): string } | number | null;
  averageWalletScore: { toString(): string } | number | null;
  highestWalletScore: number | null;
  averageParserConfidence: { toString(): string } | number | null;
  shadowBuys30m: number;
  shadowSells30m: number;
  shadowNetFlowUsd: { toString(): string } | number | null;
  shadowWalletCount: number;
};

function toNumber(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

const solanaTrackerConfirmationCache = new Map<string, {
  expiresAt: number;
  data: Pick<SmartWalletConfirmation,
    "solanaTrackerCandidateCount" |
    "solanaTrackerFirstBuyerCount" |
    "solanaTrackerTopTraderCount" |
    "solanaTrackerKnownWalletOverlap" |
    "solanaTrackerBestScoreHint"
  >;
}>();
const SOLANA_TRACKER_CONFIRMATION_CACHE_MS = 5 * 60_000;

function confirmationLevel(row: SmartWalletConfirmation, config: BuyStrategyConfig): SmartWalletConfirmation["confirmationLevel"] {
  if (
    row.buys30m >= config.minSmartWalletBuys30m &&
    row.sells30m <= config.maxSmartWalletSells30m &&
    (row.averageWalletScore ?? 0) >= config.minAvgSmartWalletScore &&
    row.netFlowUsd >= config.minSmartWalletNetFlowUsd
  ) return "strong";

  if (row.solanaTrackerKnownWalletOverlap >= 2 && (row.averageWalletScore ?? row.highestWalletScore ?? 0) >= config.minAvgSmartWalletScore) return "confirmed";
  if (row.buys30m >= config.minSmartWalletBuys30m || row.buys2h >= config.minSmartWalletBuys2h) return "confirmed";
  if (row.solanaTrackerKnownWalletOverlap >= 1) return "weak";
  if (row.buys15m >= 1 || row.buys30m >= 1) return "weak";
  return "none";
}

function countSource(candidates: SolanaTrackerWalletCandidate[], source: string) {
  return candidates.filter((candidate) => candidate.source === source).length;
}

async function getSolanaTrackerConfirmation(tokenAddress: string) {
  const empty = {
    solanaTrackerCandidateCount: 0,
    solanaTrackerFirstBuyerCount: 0,
    solanaTrackerTopTraderCount: 0,
    solanaTrackerKnownWalletOverlap: 0,
    solanaTrackerBestScoreHint: null
  };
  if (!solanaTrackerClient.isEnabled()) return empty;

  const cacheKey = tokenAddress.toLowerCase();
  const cached = solanaTrackerConfirmationCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  try {
    const [candidates, activeWallets] = await Promise.all([
      solanaTrackerClient.getWalletCandidatesForToken(tokenAddress, 20),
      trackedWalletRepository.top()
    ]);
    const qualifiedWallets = new Set(activeWallets
      .filter((wallet) => wallet.trackingStatus === "QUALIFIED_ACTIVE")
      .map((wallet) => wallet.address.toLowerCase()));
    const knownWalletOverlap = candidates.filter((candidate) => qualifiedWallets.has(candidate.wallet.toLowerCase())).length;
    const data = {
      solanaTrackerCandidateCount: candidates.length,
      solanaTrackerFirstBuyerCount: countSource(candidates, "solanatracker_first_buyers"),
      solanaTrackerTopTraderCount: countSource(candidates, "solanatracker_top_traders") + countSource(candidates, "solanatracker_pnl_traders"),
      solanaTrackerKnownWalletOverlap: knownWalletOverlap,
      solanaTrackerBestScoreHint: candidates.length ? Math.max(...candidates.map((candidate) => candidate.scoreHint)) : null
    };
    solanaTrackerConfirmationCache.set(cacheKey, { expiresAt: Date.now() + SOLANA_TRACKER_CONFIRMATION_CACHE_MS, data });
    return data;
  } catch (error) {
    logger.warn("[SOLANA_TRACKER_BUY_CONFIRMATION_FAILED]", {
      tokenAddress,
      error: error instanceof Error ? error.message : "Unknown SolanaTracker confirmation error"
    });
    solanaTrackerConfirmationCache.set(cacheKey, { expiresAt: Date.now() + 60_000, data: empty });
    return empty;
  }
}

export const smartWalletConfirmationService = {
  async getForToken(tokenAddress: string, config: BuyStrategyConfig): Promise<SmartWalletConfirmation> {
    const rows = await prisma.$queryRaw<SmartWalletRow[]>`
        SELECT
          COUNT(DISTINCT we.wallet_id) FILTER (
            WHERE tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'BUY'
            AND COALESCE(we.event_time, we.created_at) >= now() - interval '15 minutes'
          )::int AS "buys15m",
          COUNT(DISTINCT we.wallet_id) FILTER (
            WHERE tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'BUY'
            AND COALESCE(we.event_time, we.created_at) >= now() - interval '30 minutes'
          )::int AS "buys30m",
          COUNT(DISTINCT we.wallet_id) FILTER (
            WHERE tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'BUY'
            AND COALESCE(we.event_time, we.created_at) >= now() - interval '2 hours'
          )::int AS "buys2h",
          COUNT(DISTINCT we.wallet_id) FILTER (
            WHERE tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'SELL'
            AND COALESCE(we.event_time, we.created_at) >= now() - interval '30 minutes'
          )::int AS "sells30m",
          COUNT(DISTINCT we.wallet_id) FILTER (
            WHERE tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'SELL'
            AND COALESCE(we.event_time, we.created_at) >= now() - interval '2 hours'
          )::int AS "sells2h",
          COALESCE(SUM(CASE WHEN tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'BUY' THEN COALESCE(we.value_usd, 0)
            WHEN tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'SELL' THEN -COALESCE(we.value_usd, 0) ELSE 0 END), 0) AS "netFlowUsd",
          AVG(tw.wallet_score) FILTER (WHERE tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'BUY') AS "averageWalletScore",
          MAX(tw.wallet_score) FILTER (WHERE tw.tracking_status = 'QUALIFIED_ACTIVE' AND we.event_type = 'BUY')::int AS "highestWalletScore",
          AVG(we.parser_confidence) FILTER (WHERE tw.tracking_status = 'QUALIFIED_ACTIVE') AS "averageParserConfidence"
          ,COUNT(DISTINCT we.wallet_id) FILTER (WHERE tw.tracking_status = 'QUALIFIED_SHADOW'
            AND we.event_type = 'BUY' AND COALESCE(we.event_time, we.created_at) >= now() - interval '30 minutes')::int AS "shadowBuys30m"
          ,COUNT(DISTINCT we.wallet_id) FILTER (WHERE tw.tracking_status = 'QUALIFIED_SHADOW'
            AND we.event_type = 'SELL' AND COALESCE(we.event_time, we.created_at) >= now() - interval '30 minutes')::int AS "shadowSells30m"
          ,COALESCE(SUM(CASE WHEN tw.tracking_status = 'QUALIFIED_SHADOW' AND we.event_type = 'BUY' THEN COALESCE(we.value_usd, 0)
            WHEN tw.tracking_status = 'QUALIFIED_SHADOW' AND we.event_type = 'SELL' THEN -COALESCE(we.value_usd, 0) ELSE 0 END), 0) AS "shadowNetFlowUsd"
          ,COUNT(DISTINCT we.wallet_id) FILTER (WHERE tw.tracking_status = 'QUALIFIED_SHADOW')::int AS "shadowWalletCount"
        FROM wallet_events we
        JOIN tracked_wallets tw ON tw.id = we.wallet_id
        WHERE lower(we.token_mint) = lower(${tokenAddress})
          AND COALESCE(we.event_time, we.created_at) >= now() - interval '2 hours'
          AND we.parser_confidence >= ${config.minSmartWalletParserConfidence}
          AND tw.is_active = true
          AND tw.is_blacklisted = false
          AND tw.tracking_status IN ('QUALIFIED_ACTIVE', 'QUALIFIED_SHADOW')
      `;

    const row = rows[0];
    const hasQualifiedWalletActivity = (row?.buys15m ?? 0) > 0 || (row?.buys30m ?? 0) > 0 || (row?.buys2h ?? 0) > 0;
    const solanaTracker = hasQualifiedWalletActivity
      ? await getSolanaTrackerConfirmation(tokenAddress)
      : {
          solanaTrackerCandidateCount: 0,
          solanaTrackerFirstBuyerCount: 0,
          solanaTrackerTopTraderCount: 0,
          solanaTrackerKnownWalletOverlap: 0,
          solanaTrackerBestScoreHint: null
        };
    const confirmation: SmartWalletConfirmation = {
      buys15m: row?.buys15m ?? 0,
      buys30m: row?.buys30m ?? 0,
      buys2h: row?.buys2h ?? 0,
      sells30m: row?.sells30m ?? 0,
      sells2h: row?.sells2h ?? 0,
      netFlowUsd: toNumber(row?.netFlowUsd) ?? 0,
      averageWalletScore: toNumber(row?.averageWalletScore),
      highestWalletScore: row?.highestWalletScore ?? null,
      averageParserConfidence: toNumber(row?.averageParserConfidence),
      shadowBuys30m: row?.shadowBuys30m ?? 0,
      shadowSells30m: row?.shadowSells30m ?? 0,
      shadowNetFlowUsd: toNumber(row?.shadowNetFlowUsd) ?? 0,
      shadowWalletCount: row?.shadowWalletCount ?? 0,
      ...solanaTracker,
      confirmationLevel: "none"
    };
    confirmation.confirmationLevel = confirmationLevel(confirmation, config);
    return confirmation;
  }
};
