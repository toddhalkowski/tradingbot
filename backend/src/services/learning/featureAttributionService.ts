import { featurePerformanceStatsRepository } from "../../db/repositories/featurePerformanceStatsRepository.js";
import { tradeFeatureSnapshotRepository } from "../../db/repositories/tradeFeatureSnapshotRepository.js";
import type { TradeOutcomeAnalysis } from "./types.js";

function bucketMarketCap(value: number | null) {
  if (!value) return "unknown";
  if (value < 75_000) return "$30K-$75K";
  if (value < 250_000) return "$75K-$250K";
  if (value < 1_000_000) return "$250K-$1M";
  if (value < 3_000_000) return "$1M-$3M";
  if (value < 5_000_000) return "$3M-$5M";
  return "$5M+";
}

function bucketLiquidity(value: number | null) {
  if (!value) return "unknown";
  if (value < 25_000) return "$10K-$25K";
  if (value < 50_000) return "$25K-$50K";
  if (value < 100_000) return "$50K-$100K";
  if (value < 250_000) return "$100K-$250K";
  return "$250K+";
}

function bucketPairAge(minutes: number | null) {
  if (minutes === null || minutes === undefined) return "unknown";
  if (minutes < 15) return "<15m";
  if (minutes < 60) return "15m-1h";
  if (minutes < 360) return "1h-6h";
  if (minutes < 1440) return "6h-24h";
  return "24h+";
}

function pct(count: number, total: number) {
  return total ? (count / total) * 100 : 0;
}

function avg(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export const featureAttributionService = {
  async buildFeatureRows(outcomes: TradeOutcomeAnalysis[]) {
    const rows: Array<TradeOutcomeAnalysis & { featureName: string; featureBucket: string }> = [];
    for (const outcome of outcomes) {
      const snapshot = await tradeFeatureSnapshotRepository.findEntryForPosition(outcome.paperPositionId);
      const market = (snapshot?.marketFeaturesJson ?? {}) as Record<string, unknown>;
      const strategy = (snapshot?.strategyFeaturesJson ?? {}) as Record<string, unknown>;
      const smartWallet = (snapshot?.smartWalletFeaturesJson ?? {}) as Record<string, unknown>;
      rows.push({ ...outcome, featureName: "setup_type", featureBucket: String(strategy.setupType ?? "UNKNOWN") });
      rows.push({ ...outcome, featureName: "market_cap_bucket", featureBucket: bucketMarketCap(Number(market.marketCap ?? 0) || null) });
      rows.push({ ...outcome, featureName: "liquidity_bucket", featureBucket: bucketLiquidity(Number(market.liquidityUsd ?? 0) || null) });
      rows.push({ ...outcome, featureName: "pair_age_bucket", featureBucket: bucketPairAge(Number(market.pairAgeMinutes ?? 0) || null) });
      rows.push({ ...outcome, featureName: "smart_wallet_confirmation", featureBucket: String(smartWallet.strongestWalletLabel ?? "none") });
      rows.push({ ...outcome, featureName: "momentum_5m", featureBucket: Number(market.priceChange5m ?? 0) > 80 ? "overextended" : Number(market.priceChange5m ?? 0) > 10 ? "strong" : "quiet" });
      rows.push({ ...outcome, featureName: "rolling_market_regime", featureBucket: String(market.rollingRegime ?? "unknown") });
      rows.push({ ...outcome, featureName: "order_flow_quality", featureBucket: String(market.orderFlowQuality ?? "unknown") });
      rows.push({
        ...outcome,
        featureName: "contextual_confidence",
        featureBucket: Number(market.contextualConfidencePercent ?? 0) >= 70
          ? "high"
          : Number(market.contextualConfidencePercent ?? 0) >= 55
            ? "moderate"
            : "low"
      });
    }
    return rows;
  },

  async updateStats(strategyConfigVersionId: string | null, outcomes: TradeOutcomeAnalysis[]) {
    const featureRows = await this.buildFeatureRows(outcomes);
    const groups = new Map<string, typeof featureRows>();
    for (const row of featureRows) {
      const key = `${row.featureName}:${row.featureBucket}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const saved = [];
    for (const group of groups.values()) {
      const first = group[0];
      const tradeCount = group.length;
      const winners = group.filter((item) => item.finalReturnPercent > 0);
      const falsePositives = group.filter((item) => item.outcomeLabel === "FALSE_POSITIVE");
      const stopLosses = group.filter((item) => item.didStopOut);
      const avgReturn = avg(group.map((item) => item.finalReturnPercent));
      const contributionScore = avgReturn + pct(winners.length, tradeCount) * 0.4 - pct(stopLosses.length, tradeCount) * 0.5;
      saved.push(await featurePerformanceStatsRepository.upsert({
        strategyConfigVersionId,
        featureName: first.featureName,
        featureBucket: first.featureBucket,
        tradeCount,
        winRate: pct(winners.length, tradeCount),
        hit2xRate: pct(group.filter((item) => item.didHit2x).length, tradeCount),
        averageReturnPercent: avgReturn,
        averageMaxGainPercent: avg(group.map((item) => item.maxGainPercent)),
        averageMaxDrawdownPercent: avg(group.map((item) => item.maxDrawdownPercent)),
        stopLossRate: pct(stopLosses.length, tradeCount),
        falsePositiveRate: pct(falsePositives.length, tradeCount),
        contributionScore,
        confidenceScore: Math.min(100, tradeCount * 5)
      }));
    }
    return saved;
  }
};
