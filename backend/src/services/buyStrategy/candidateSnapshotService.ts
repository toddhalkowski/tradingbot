import { prisma } from "../../db/client.js";
import { candidateMarketSnapshotRepository } from "../../db/repositories/candidateMarketSnapshotRepository.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { BuyRiskState } from "./types.js";
import type { MarketIntelligence } from "./marketIntelligenceService.js";
import { actualParticipantService } from "./actualParticipantService.js";

type WalletFlowRow = { uniqueBuyers: number; uniqueSellers: number };
export type CandidateFlowAnalysis = {
  actualUniqueParticipants5m: number | null;
  participantSampleSize: number;
  participantSampledAddress: string | null;
  participantSampledAddressType: string | null;
  participantAddressTransactionCount: number;
  participantSource: string;
  actualUniqueBuyers5m: number | null;
  actualUniqueSellers5m: number | null;
  rawUniqueParticipants5m: number | null;
  rawUniqueBuyers5m: number | null;
  rawUniqueSellers5m: number | null;
  largestBuyerShare: number | null;
  largestSellerShare: number | null;
  buyerConcentrationHhi: number | null;
  sellerConcentrationHhi: number | null;
  participantOldestTransactionAt: string | null;
  participantCoveredSeconds5m: number;
  participantCoveragePercent5m: number;
  participantSkippedTransactions: number;
  participantPaginationTruncated: boolean;
  participantConfidence: string;
  participantMissingReasons: string[];
  trackedUniqueBuyers15m: number;
  trackedUniqueSellers15m: number;
  holderChange: number | null;
  holderFlow: "GROWING" | "STABLE" | "SHRINKING" | "UNKNOWN";
};

function holderFlow(change: number | null) {
  if (change === null) return "UNKNOWN";
  if (change >= 5) return "GROWING";
  if (change <= -3) return "SHRINKING";
  return "STABLE";
}

export const candidateSnapshotService = {
  async analyze(
    pair: NormalizedDexPair,
    intelligence: MarketIntelligence,
    risk: BuyRiskState,
    allowPaidOnChain = false
  ): Promise<CandidateFlowAnalysis> {
    const [previous, walletRows, participants] = await Promise.all([
      candidateMarketSnapshotRepository.recent(pair.tokenAddress),
      prisma.$queryRaw<WalletFlowRow[]>`
        SELECT
          COUNT(DISTINCT wallet_id) FILTER (WHERE event_type = 'BUY')::int AS "uniqueBuyers",
          COUNT(DISTINCT wallet_id) FILTER (WHERE event_type = 'SELL')::int AS "uniqueSellers"
        FROM wallet_events
        WHERE lower(token_mint) = lower(${pair.tokenAddress})
          AND COALESCE(event_time, created_at) >= now() - interval '15 minutes'
      `,
      allowPaidOnChain
        ? actualParticipantService.inspect(pair.pairAddress, pair.tokenAddress)
        : Promise.resolve({
            uniqueParticipants5m: null,
            uniqueBuyers5m: null,
            uniqueSellers5m: null,
            rawUniqueParticipants5m: null,
            rawUniqueBuyers5m: null,
            rawUniqueSellers5m: null,
            largestBuyerShare: null,
            largestSellerShare: null,
            buyerConcentrationHhi: null,
            sellerConcentrationHhi: null,
            sampledTransactions: 0,
            sampledAddress: null,
            sampledAddressType: null,
            addressTransactionCount: 0,
            oldestTransactionAt: null,
            coveredSeconds5m: 0,
            coveragePercent5m: 0,
            skippedTransactions: 0,
            paginationTruncated: false,
            confidence: "UNAVAILABLE" as const,
            missingReasons: ["PAID_ONCHAIN_NOT_REQUESTED"],
            source: "unavailable" as const,
            observedAt: new Date().toISOString()
          })
    ]);
    const trackedUniqueBuyers15m = walletRows[0]?.uniqueBuyers ?? 0;
    const trackedUniqueSellers15m = walletRows[0]?.uniqueSellers ?? 0;
    const holderChange = risk.solanaTrackerHolderCount !== null && previous?.holderCount !== null && previous?.holderCount !== undefined
      ? risk.solanaTrackerHolderCount - previous.holderCount
      : null;
    const flow = holderFlow(holderChange);
    const persistedParticipantsAreFresh = Boolean(
      previous?.observedAt &&
      Date.now() - previous.observedAt.getTime() <= 10 * 60_000 &&
      previous.actualUniqueParticipants5m !== null &&
      ["HIGH", "MEDIUM"].includes(previous.participantConfidence ?? "") &&
      (previous.participantCoveragePercent5m ?? 0) >= 50 &&
      previous.participantPaginationTruncated !== true
    );

    return {
      actualUniqueParticipants5m:
        participants.uniqueParticipants5m ??
        (persistedParticipantsAreFresh ? previous?.actualUniqueParticipants5m ?? null : null),
      participantSampleSize:
        participants.uniqueParticipants5m !== null
          ? participants.sampledTransactions
          : persistedParticipantsAreFresh ? previous?.participantSampleSize ?? 0 : 0,
      participantSource:
        participants.uniqueParticipants5m !== null
          ? participants.source
          : persistedParticipantsAreFresh ? `${previous?.participantSource ?? "persisted"}_cache` : "unavailable",
      participantSampledAddress: participants.sampledAddress,
      participantSampledAddressType: participants.sampledAddressType,
      participantAddressTransactionCount: participants.addressTransactionCount,
      actualUniqueBuyers5m: participants.uniqueBuyers5m,
      actualUniqueSellers5m: participants.uniqueSellers5m,
      rawUniqueParticipants5m: participants.rawUniqueParticipants5m,
      rawUniqueBuyers5m: participants.rawUniqueBuyers5m,
      rawUniqueSellers5m: participants.rawUniqueSellers5m,
      largestBuyerShare: participants.largestBuyerShare,
      largestSellerShare: participants.largestSellerShare,
      buyerConcentrationHhi: participants.buyerConcentrationHhi,
      sellerConcentrationHhi: participants.sellerConcentrationHhi,
      participantOldestTransactionAt: participants.oldestTransactionAt,
      participantCoveredSeconds5m: participants.coveredSeconds5m,
      participantCoveragePercent5m: participants.coveragePercent5m,
      participantSkippedTransactions: participants.skippedTransactions,
      participantPaginationTruncated: participants.paginationTruncated,
      participantConfidence: participants.confidence,
      participantMissingReasons: participants.missingReasons,
      trackedUniqueBuyers15m,
      trackedUniqueSellers15m,
      holderChange,
      holderFlow: flow as "GROWING" | "STABLE" | "SHRINKING" | "UNKNOWN"
    };
  },

  async persist(
    pair: NormalizedDexPair,
    intelligence: MarketIntelligence,
    risk: BuyRiskState,
    analysis: CandidateFlowAnalysis
  ) {
    const observedOwnership = risk.observationalOwnershipRisk;
    await candidateMarketSnapshotRepository.persist({
      tokenAddress: pair.tokenAddress,
      pairAddress: pair.pairAddress,
      priceUsd: pair.priceUsd,
      marketCapUsd: pair.marketCap ?? pair.fdv,
      liquidityUsd: pair.liquidityUsd,
      volume5m: pair.volume5m,
      buys5m: pair.buys5m,
      sells5m: pair.sells5m,
      actualUniqueParticipants5m: analysis.actualUniqueParticipants5m,
      participantSampleSize: analysis.participantSampleSize,
      participantSource: analysis.participantSource,
      trackedUniqueBuyers15m: analysis.trackedUniqueBuyers15m,
      trackedUniqueSellers15m: analysis.trackedUniqueSellers15m,
      holderCount: risk.solanaTrackerHolderCount,
      holderChange: analysis.holderChange,
      holderFlow: analysis.holderFlow,
      tokenRegime: intelligence.regime,
      solRegime: intelligence.solRegime,
      memeMarketRegime: intelligence.memeMarketRegime,
      creatorRisk: observedOwnership?.creatorRisk ?? risk.creatorRisk,
      connectedWalletRisk: observedOwnership?.connectedWalletRisk ?? risk.connectedWalletRisk,
      snapshotJson: {
        priceChange5m: pair.priceChange5m,
        priceChange1h: pair.priceChange1h,
        priceTrendPercent: intelligence.priceTrendPercent,
        volumeAcceleration: intelligence.volumeAcceleration,
        volumeRetentionRatio: intelligence.volumeRetentionRatio,
        buyPressure: intelligence.buyPressure,
        buyPressureChange: intelligence.buyPressureChange,
        positiveBuyPressureObservations: intelligence.positiveBuyPressureObservations,
        breakoutPersistenceObservations: intelligence.breakoutPersistenceObservations,
        recentWindowSampleCount: intelligence.recentWindowSampleCount,
        recentBreakoutObservations: intelligence.recentBreakoutObservations,
        recentPositiveBuyPressureObservations: intelligence.recentPositiveBuyPressureObservations,
        recentLiquidityChangePercent: intelligence.recentLiquidityChangePercent,
        recentVolumeRetentionRatio: intelligence.recentVolumeRetentionRatio,
        confirmationWindowMinutes: intelligence.confirmationWindowMinutes,
        confirmationObservationCount: intelligence.confirmationObservationCount ?? 0,
        confirmationSpanMinutes: intelligence.confirmationSpanMinutes ?? null,
        fullWindowMaxLiquidityDrawdownPercent: intelligence.fullWindowMaxLiquidityDrawdownPercent,
        fullWindowWorstPriceChange5m: intelligence.fullWindowWorstPriceChange5m,
        fullWindowPriceRangePercent: intelligence.fullWindowPriceRangePercent,
        fullWindowRecoveryFromLowPercent: intelligence.fullWindowRecoveryFromLowPercent,
        lastCrashObservedAt: intelligence.lastCrashObservedAt,
        minutesSinceLastCrash: intelligence.minutesSinceLastCrash,
        crashRecoveryCooldownActive: intelligence.crashRecoveryCooldownActive,
        priceAcceleration: intelligence.priceAcceleration,
        liquidityChangePercent: intelligence.liquidityChangePercent,
        actualUniqueParticipants5m: analysis.actualUniqueParticipants5m,
        participantSampleSize: analysis.participantSampleSize,
        participantSource: analysis.participantSource,
        participantSampledAddress: analysis.participantSampledAddress,
        participantSampledAddressType: analysis.participantSampledAddressType,
        participantAddressTransactionCount: analysis.participantAddressTransactionCount,
        actualUniqueBuyers5m: analysis.actualUniqueBuyers5m,
        actualUniqueSellers5m: analysis.actualUniqueSellers5m,
        rawUniqueParticipants5m: analysis.rawUniqueParticipants5m,
        rawUniqueBuyers5m: analysis.rawUniqueBuyers5m,
        rawUniqueSellers5m: analysis.rawUniqueSellers5m,
        largestBuyerShare: analysis.largestBuyerShare,
        largestSellerShare: analysis.largestSellerShare,
        buyerConcentrationHhi: analysis.buyerConcentrationHhi,
        sellerConcentrationHhi: analysis.sellerConcentrationHhi,
        participantOldestTransactionAt: analysis.participantOldestTransactionAt,
        participantCoveredSeconds5m: analysis.participantCoveredSeconds5m,
        participantCoveragePercent5m: analysis.participantCoveragePercent5m,
        participantSkippedTransactions: analysis.participantSkippedTransactions,
        participantPaginationTruncated: analysis.participantPaginationTruncated,
        participantConfidence: analysis.participantConfidence,
        participantMissingReasons: analysis.participantMissingReasons,
        trackedUniqueBuyers15m: analysis.trackedUniqueBuyers15m,
        trackedUniqueSellers15m: analysis.trackedUniqueSellers15m,
        holderFlow: analysis.holderFlow,
        ownershipSource: observedOwnership?.source ?? "active_strategy",
        topHolderPercent: observedOwnership?.topHolderPercent ?? risk.solanaTrackerTopHolderPercent,
        top10Percent: observedOwnership?.top10Percent ?? null,
        creatorAddress: observedOwnership?.creatorAddress ?? risk.creatorAddress,
        creatorMethod: observedOwnership?.creatorMethod ?? "unavailable",
        creatorConfidence: observedOwnership?.creatorConfidence ?? "UNAVAILABLE",
        creatorHoldingPercent: observedOwnership?.creatorHoldingPercent ?? risk.creatorHoldingPercent,
        creatorRisk: observedOwnership?.creatorRisk ?? risk.creatorRisk,
        connectedWalletCount: observedOwnership?.connectedWalletCount ?? risk.connectedWalletCount,
        connectedWalletPercent: observedOwnership?.connectedWalletPercent ?? risk.connectedWalletPercent,
        connectedWalletRisk: observedOwnership?.connectedWalletRisk ?? risk.connectedWalletRisk,
        commonFunderClusters: observedOwnership?.commonFunderClusters ?? 0,
        liquiditySupplierAddress: observedOwnership?.liquiditySupplierAddress ?? null,
        liquiditySupplierConfidence: observedOwnership?.liquiditySupplierConfidence ?? "UNAVAILABLE",
        lpTokenOwnership: observedOwnership?.lpTokenOwnership ?? null,
        lpLockStatus: observedOwnership?.lpLockStatus ?? null,
        lpBurnStatus: observedOwnership?.lpBurnStatus ?? null,
        singleAddressCanRemoveLiquidity: observedOwnership?.singleAddressCanRemoveLiquidity ?? null,
        poolMigrationAuthority: observedOwnership?.poolMigrationAuthority ?? null,
        creatorHoldingChangePercent: observedOwnership?.creatorHoldingChangePercent ?? null,
        creatorSellingObserved: observedOwnership?.creatorSellingObserved ?? null,
        ownershipSignalConfidence: observedOwnership?.signalConfidence ?? "UNAVAILABLE",
        ownershipStrategyInfluenceAllowed: observedOwnership?.strategyInfluenceAllowed ?? false,
        ownershipValidationSampleSize: observedOwnership?.validationSampleSize ?? 0,
        ownershipValidationAccuracyPercent: observedOwnership?.validationAccuracyPercent ?? null,
        ownershipValidationStatus: observedOwnership?.validationStatus ?? "UNAVAILABLE",
        ownershipMissingReasons: observedOwnership?.missingReasons ?? [],
        ownershipRisks: observedOwnership?.risks ?? risk.solanaTrackerRiskReasons
      }
    });
  }
};
