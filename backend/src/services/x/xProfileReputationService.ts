import { prisma } from "../../db/client.js";
import { dexScreenerClient } from "../../integrations/dexScreener/dexScreenerClient.js";
import { logger } from "../../utils/logger.js";
import { xAccountWatchlistService } from "./xAccountWatchlistService.js";
import { xAuthorTimingService } from "./xAuthorTimingService.js";
import { estimateCallNetReturn, X_CALL_EXECUTION_COST_VERSION } from "./xCallExecutionCostService.js";

const MEASUREMENT_VERSION = "persisted-exact-call-timeline-v2";
const MAX_TARGET_DISTANCE_MS = 15 * 60_000;
const TARGET_WINDOW_MINUTES = 15;

export function isProfileMeasurementDue(observedAt: Date, nowMs: number, targetHours: number) {
  const ageMinutes = (nowMs - observedAt.getTime()) / 60_000;
  return ageMinutes >= targetHours * 60 && ageMinutes <= targetHours * 60 + TARGET_WINDOW_MINUTES;
}

function numberValue(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

function percentChange(current: number, entry: number) {
  return entry > 0 ? ((current - entry) / entry) * 100 : 0;
}

export function calculateBayesianProfileReputation(input: {
  measuredCallCount: number;
  winningCallCount: number;
  averageReturn24h: number;
}) {
  const bayesianAccuracy = ((input.winningCallCount + 2) / (input.measuredCallCount + 4)) * 100;
  const confidence = Math.min(1, input.measuredCallCount / 10);
  const returnSignal = Math.max(-20, Math.min(20, input.averageReturn24h));
  let reputationScore = Math.round(
    50 + (bayesianAccuracy - 50) * confidence + returnSignal * 0.3 * confidence
  );
  if (input.measuredCallCount < 5) reputationScore = Math.min(49, reputationScore);
  else if (input.measuredCallCount < 10) reputationScore = Math.min(69, reputationScore);
  return Math.max(0, Math.min(100, reputationScore));
}

async function recalculateAuthor(authorId: string) {
  const [postCount, measured, timingCalls] = await Promise.all([
    prisma.xNarrativePost.count({ where: { authorId } }),
    prisma.xProfileTokenCall.findMany({
      where: { authorId, finalOutcome: { not: null }, measurementVersion: MEASUREMENT_VERSION },
      select: { finalOutcome: true, return24hPercent: true, netReturn24hPercent: true }
    }),
    prisma.xProfileTokenCall.findMany({
      where: { authorId, timingClassification: { not: null } },
      select: {
        timingClassification: true,
        maxDrawdownAfterPostPercent: true,
        exitLiquiditySufficient24h: true
      }
    })
  ]);
  const wins = measured.filter((call) => call.finalOutcome === "WIN").length;
  const losses = measured.filter((call) => call.finalOutcome === "LOSS").length;
  const accuracy = measured.length ? (wins / measured.length) * 100 : 0;
  const averageReturn = measured.length
    ? measured.reduce((sum, call) => sum + (numberValue(call.netReturn24hPercent) ?? numberValue(call.return24hPercent) ?? 0), 0) / measured.length
    : 0;
  const baselineReputationScore = calculateBayesianProfileReputation({
    measuredCallCount: measured.length,
    winningCallCount: wins,
    averageReturn24h: averageReturn
  });
  const timingCount = (classification: string) => timingCalls.filter((call) => call.timingClassification === classification).length;
  const earlyDiscoveryCount = timingCount("EARLY_DISCOVERY");
  const breakoutConfirmationCount = timingCount("BREAKOUT_CONFIRMATION");
  const lateAmplifierCount = timingCount("LATE_AMPLIFIER");
  const peakAdjacentCount = timingCount("PEAK_ADJACENT");
  const coordinatedPromotionCount = timingCount("COORDINATED_PROMOTER");
  const rugExposureCount = timingCalls.filter((call) =>
    (numberValue(call.maxDrawdownAfterPostPercent) ?? 0) <= -60
  ).length;
  const inadequateExitCount = timingCalls.filter((call) => call.exitLiquiditySufficient24h === false).length;
  const evidenceConfidence = Math.min(1, measured.length / 10);
  const timingAdjustment = Math.round(evidenceConfidence * (
    earlyDiscoveryCount * 2 + breakoutConfirmationCount - lateAmplifierCount * 3 -
    peakAdjacentCount * 5 - coordinatedPromotionCount * 5 - rugExposureCount * 7 - inadequateExitCount * 4
  ));
  const reputationScore = Math.max(0, Math.min(100, baselineReputationScore + Math.max(-25, Math.min(15, timingAdjustment))));
  const rankedTiming = [
    { classification: "EARLY_DISCOVERY", count: earlyDiscoveryCount },
    { classification: "BREAKOUT_CONFIRMATION", count: breakoutConfirmationCount },
    { classification: "LATE_AMPLIFIER", count: lateAmplifierCount }
  ].sort((a, b) => b.count - a.count);
  const primaryTiming = coordinatedPromotionCount >= 2 ? "COORDINATED_PROMOTER" :
    peakAdjacentCount >= 2 ? "PEAK_ADJACENT" :
    rankedTiming[0].count > 0 ? rankedTiming[0].classification : null;
  await prisma.xProfileReputation.upsert({
    where: { authorId },
    create: {
      authorId,
      observedPostCount: postCount,
      measuredCallCount: measured.length,
      winningCallCount: wins,
      losingCallCount: losses,
      accuracyPercent: accuracy,
      averageReturn24h: averageReturn,
      averageNetReturn24h: averageReturn,
      reputationScore,
      rugExposureCount,
      earlyDiscoveryCount, breakoutConfirmationCount, lateAmplifierCount,
      peakAdjacentCount, coordinatedPromotionCount, timingMeasuredCallCount: timingCalls.length,
      authorTimingClassification: primaryTiming, authorTimingClassifiedAt: timingCalls.length ? new Date() : null
    },
    update: {
      observedPostCount: postCount,
      measuredCallCount: measured.length,
      winningCallCount: wins,
      losingCallCount: losses,
      accuracyPercent: accuracy,
      averageReturn24h: averageReturn,
      averageNetReturn24h: averageReturn,
      reputationScore,
      rugExposureCount,
      earlyDiscoveryCount, breakoutConfirmationCount, lateAmplifierCount,
      peakAdjacentCount, coordinatedPromotionCount, timingMeasuredCallCount: timingCalls.length,
      authorTimingClassification: primaryTiming, authorTimingClassifiedAt: timingCalls.length ? new Date() : null,
      lastSeenAt: new Date()
    }
  });
  return { authorId, measuredCallCount: measured.length, reputationScore };
}

async function closestPersistedPrice(callId: string, tokenAddress: string, target: Date) {
  const rows = await prisma.$queryRaw<Array<{ observedAt: Date; priceUsd: { toString(): string }; liquidityUsd: { toString(): string } | null; source: string }>>`
    SELECT "observedAt", "priceUsd", "liquidityUsd", source
    FROM (
      SELECT observed_at AS "observedAt", price_usd AS "priceUsd", liquidity_usd AS "liquidityUsd", source
      FROM x_profile_price_observations
      WHERE call_id = ${callId}::uuid
      UNION ALL
      SELECT observed_at AS "observedAt", price_usd AS "priceUsd", liquidity_usd AS "liquidityUsd", 'CANDIDATE_SNAPSHOT' AS source
      FROM candidate_market_snapshots
      WHERE lower(token_address) = lower(${tokenAddress}) AND price_usd IS NOT NULL
    ) timeline
    WHERE "observedAt" BETWEEN ${new Date(target.getTime() - MAX_TARGET_DISTANCE_MS)} AND ${new Date(target.getTime() + MAX_TARGET_DISTANCE_MS)}
    ORDER BY abs(extract(epoch FROM ("observedAt" - ${target}::timestamp))) ASC
    LIMIT 1
  `;
  const row = rows[0];
  return row ? {
    ...row,
    priceUsd: Number(row.priceUsd.toString()),
    liquidityUsd: row.liquidityUsd === null ? null : Number(row.liquidityUsd.toString())
  } : null;
}

export const xProfileReputationService = {
  async evaluatePendingCalls(limit = 40) {
    const now = Date.now();
    const targetWindow = (hours: number) => ({
      gte: new Date(now - (hours * 60 + TARGET_WINDOW_MINUTES) * 60_000),
      lte: new Date(now - hours * 3_600_000)
    });
    const calls = await prisma.xProfileTokenCall.findMany({
      where: {
        OR: [
          { return5mPercent: null, mentionedAt: targetWindow(5 / 60) },
          { return15mPercent: null, mentionedAt: targetWindow(15 / 60) },
          { return1hPercent: null, mentionedAt: targetWindow(1) },
          { return6hPercent: null, mentionedAt: targetWindow(6) },
          { return24hPercent: null, mentionedAt: targetWindow(24) }
        ]
      },
      orderBy: { mentionedAt: "asc" },
      take: limit
    });
    const touchedAuthors = new Set<string>();
    let evaluated = 0;

    for (const call of calls) {
      try {
        const pair = await dexScreenerClient.enrichToken("solana", call.tokenAddress);
        const postingAnchor = await closestPersistedPrice(call.id, call.tokenAddress, call.mentionedAt);
        const entryPrice = postingAnchor?.priceUsd ?? numberValue(call.postingPriceUsd) ?? numberValue(call.entryPriceUsd);
        if (!pair?.priceUsd || !entryPrice) continue;
        const observationTime = new Date();
        // The worker runs once per minute. Keep a small idempotency window while
        // persisting the quote at the actual horizon instead of suppressing the
        // 5m and 15m observations behind a 45-minute dedupe window.
        const recentObservation = await prisma.xProfilePriceObservation.findFirst({
          where: { callId: call.id, observedAt: { gte: new Date(now - 45_000) } },
          select: { id: true }
        });
        if (!recentObservation) {
          await prisma.xProfilePriceObservation.create({
            data: {
              callId: call.id,
              observedAt: observationTime,
              priceUsd: pair.priceUsd,
              liquidityUsd: pair.liquidityUsd,
              source: "DEXSCREENER_SCHEDULED_HORIZON"
            }
          });
        }
        const inTargetWindow = (hours: number) => isProfileMeasurementDue(call.mentionedAt, now, hours);
        const update: {
          postingPriceUsd?: number;
          postingLiquidityUsd?: number | null;
          postingMarketObservedAt?: Date;
          postingAnchorDistanceSeconds?: number;
          return5mPercent?: number;
          return15mPercent?: number;
          return1hPercent?: number;
          return6hPercent?: number;
          return24hPercent?: number;
          netReturn5mPercent?: number;
          netReturn15mPercent?: number;
          netReturn1hPercent?: number;
          netReturn6hPercent?: number;
          netReturn24hPercent?: number;
          executionCostMeasurementVersion?: string;
          exitLiquiditySufficient5m?: boolean;
          exitLiquiditySufficient15m?: boolean;
          exitLiquiditySufficient1h?: boolean;
          exitLiquiditySufficient6h?: boolean;
          exitLiquiditySufficient24h?: boolean;
          exitLiquidityReason5m?: string;
          exitLiquidityReason15m?: string;
          exitLiquidityReason1h?: string;
          exitLiquidityReason6h?: string;
          exitLiquidityReason24h?: string;
          finalOutcome?: string;
          evaluatedAt?: Date;
          measurementVersion?: string;
          measurementCompletenessStatus?: string;
          measurementMissingHorizons?: string[];
          measurementFailureReasons?: string[];
          measurementLastAttemptAt?: Date;
        } = {};
        if (postingAnchor) {
          update.postingPriceUsd = postingAnchor.priceUsd;
          update.postingLiquidityUsd = postingAnchor.liquidityUsd;
          update.postingMarketObservedAt = postingAnchor.observedAt;
          update.postingAnchorDistanceSeconds = Math.round(Math.abs(postingAnchor.observedAt.getTime() - call.mentionedAt.getTime()) / 1_000);
        }
        const measure = async (minutes: number) => {
          const price = await closestPersistedPrice(call.id, call.tokenAddress, new Date(call.mentionedAt.getTime() + minutes * 60_000));
          if (!price) return null;
          const gross = percentChange(price.priceUsd, entryPrice);
          const execution = estimateCallNetReturn({
            grossReturnPercent: gross,
            entryLiquidityUsd: postingAnchor?.liquidityUsd ?? numberValue(call.postingLiquidityUsd) ?? numberValue(call.entryLiquidityUsd),
            exitLiquidityUsd: price.liquidityUsd
          });
          return { price, gross, execution };
        };
        if (inTargetWindow(5 / 60) && call.return5mPercent === null) {
          const result = await measure(5);
          if (result) {
            update.return5mPercent = result.gross;
            update.netReturn5mPercent = result.execution.netReturnPercent;
            update.exitLiquiditySufficient5m = result.execution.exitLiquiditySufficient;
            update.exitLiquidityReason5m = result.execution.exitLiquidityReason;
            update.executionCostMeasurementVersion = X_CALL_EXECUTION_COST_VERSION;
          }
        }
        if (inTargetWindow(15 / 60) && call.return15mPercent === null) {
          const result = await measure(15);
          if (result) {
            update.return15mPercent = result.gross;
            update.netReturn15mPercent = result.execution.netReturnPercent;
            update.exitLiquiditySufficient15m = result.execution.exitLiquiditySufficient;
            update.exitLiquidityReason15m = result.execution.exitLiquidityReason;
            update.executionCostMeasurementVersion = X_CALL_EXECUTION_COST_VERSION;
          }
        }
        if (inTargetWindow(1) && call.return1hPercent === null) {
          const price = await closestPersistedPrice(call.id, call.tokenAddress, new Date(call.mentionedAt.getTime() + 3_600_000));
          if (price) {
            update.return1hPercent = percentChange(price.priceUsd, entryPrice);
            const execution = estimateCallNetReturn({
              grossReturnPercent: update.return1hPercent,
              entryLiquidityUsd: postingAnchor?.liquidityUsd ?? numberValue(call.entryLiquidityUsd), exitLiquidityUsd: price.liquidityUsd
            });
            update.netReturn1hPercent = execution.netReturnPercent;
            update.exitLiquiditySufficient1h = execution.exitLiquiditySufficient;
            update.exitLiquidityReason1h = execution.exitLiquidityReason;
            update.executionCostMeasurementVersion = X_CALL_EXECUTION_COST_VERSION;
          }
        }
        if (inTargetWindow(6) && call.return6hPercent === null) {
          const price = await closestPersistedPrice(call.id, call.tokenAddress, new Date(call.mentionedAt.getTime() + 6 * 3_600_000));
          if (price) {
            update.return6hPercent = percentChange(price.priceUsd, entryPrice);
            const execution = estimateCallNetReturn({
              grossReturnPercent: update.return6hPercent,
              entryLiquidityUsd: postingAnchor?.liquidityUsd ?? numberValue(call.entryLiquidityUsd), exitLiquidityUsd: price.liquidityUsd
            });
            update.netReturn6hPercent = execution.netReturnPercent;
            update.exitLiquiditySufficient6h = execution.exitLiquiditySufficient;
            update.exitLiquidityReason6h = execution.exitLiquidityReason;
            update.executionCostMeasurementVersion = X_CALL_EXECUTION_COST_VERSION;
          }
        }
        if (inTargetWindow(24) && call.return24hPercent === null) {
          const price = await closestPersistedPrice(call.id, call.tokenAddress, new Date(call.mentionedAt.getTime() + 24 * 3_600_000));
          if (price) {
            const result = percentChange(price.priceUsd, entryPrice);
            const netResult = estimateCallNetReturn({
              grossReturnPercent: result,
              entryLiquidityUsd: numberValue(call.entryLiquidityUsd), exitLiquidityUsd: price.liquidityUsd
            }).netReturnPercent;
            update.return24hPercent = result;
            update.netReturn24hPercent = netResult;
            const execution = estimateCallNetReturn({
              grossReturnPercent: result,
              entryLiquidityUsd: postingAnchor?.liquidityUsd ?? numberValue(call.entryLiquidityUsd), exitLiquidityUsd: price.liquidityUsd
            });
            update.exitLiquiditySufficient24h = execution.exitLiquiditySufficient;
            update.exitLiquidityReason24h = execution.exitLiquidityReason;
            update.executionCostMeasurementVersion = X_CALL_EXECUTION_COST_VERSION;
            update.finalOutcome = netResult >= 20 ? "WIN" : netResult <= -20 ? "LOSS" : "NEUTRAL";
            update.evaluatedAt = new Date();
            update.measurementVersion = MEASUREMENT_VERSION;
          }
        }
        update.measurementLastAttemptAt = new Date();
        if (Object.keys(update).length) {
          const horizonValues = {
            "5m": update.return5mPercent ?? numberValue(call.return5mPercent),
            "15m": update.return15mPercent ?? numberValue(call.return15mPercent),
            "1h": update.return1hPercent ?? numberValue(call.return1hPercent),
            "6h": update.return6hPercent ?? numberValue(call.return6hPercent),
            "24h": update.return24hPercent ?? numberValue(call.return24hPercent)
          };
          const missingHorizons = Object.entries(horizonValues)
            .filter(([, value]) => value === null)
            .map(([horizon]) => horizon);
          const anchorDistanceSeconds = update.postingAnchorDistanceSeconds ?? call.postingAnchorDistanceSeconds;
          const anchorReliable = anchorDistanceSeconds !== null && anchorDistanceSeconds <= 15 * 60;
          const measuredHorizonCount = Object.keys(horizonValues).length - missingHorizons.length;
          update.measurementCompletenessStatus = anchorReliable && missingHorizons.length === 0
            ? "COMPLETE"
            : anchorReliable && measuredHorizonCount > 0
              ? "PARTIAL"
              : "INSUFFICIENT_DATA";
          update.measurementMissingHorizons = missingHorizons;
          update.measurementFailureReasons = anchorReliable
            ? []
            : [anchorDistanceSeconds === null
              ? "No market observation was available within 15 minutes of the X post."
              : `Closest market observation was ${anchorDistanceSeconds} seconds from the X post; maximum is 900 seconds.`];
          update.measurementLastAttemptAt = new Date();
          await prisma.xProfileTokenCall.update({ where: { id: call.id }, data: update });
          await xAuthorTimingService.measureCall(call.id);
          evaluated += 1;
          touchedAuthors.add(call.authorId);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown profile call evaluation error";
        await prisma.xProfileTokenCall.update({
          where: { id: call.id },
          data: {
            measurementCompletenessStatus: "INSUFFICIENT_DATA",
            measurementFailureReasons: Array.from(new Set([...call.measurementFailureReasons, message])).slice(-5),
            measurementLastAttemptAt: new Date()
          }
        }).catch(() => undefined);
        logger.warn("[X_PROFILE_CALL_EVALUATION_FAILED]", {
          callId: call.id,
          error: message
        });
      }
    }

    for (const authorId of touchedAuthors) {
      await recalculateAuthor(authorId);
    }
    if (touchedAuthors.size) await xAccountWatchlistService.reclassify();
    return { checked: calls.length, evaluated, profilesUpdated: touchedAuthors.size };
  },

  async repairHistoricalFromPersistedTimelines(limit = 10_000) {
    const calls = await prisma.xProfileTokenCall.findMany({
      orderBy: { observedAt: "asc" },
      take: limit
    });
    let repaired = 0;
    for (const call of calls) {
      const entryPrice = numberValue(call.entryPriceUsd);
      if (!entryPrice) continue;
      const prices = await Promise.all([1, 6, 24].map((hours) =>
        closestPersistedPrice(call.id, call.tokenAddress, new Date(call.mentionedAt.getTime() + hours * 3_600_000))
      ));
      const [oneHour, sixHour, twentyFourHour] = prices;
      if (!twentyFourHour) continue;
      const return24h = percentChange(twentyFourHour.priceUsd, entryPrice);
      const net1h = oneHour ? estimateCallNetReturn({
        grossReturnPercent: percentChange(oneHour.priceUsd, entryPrice),
        entryLiquidityUsd: numberValue(call.entryLiquidityUsd), exitLiquidityUsd: oneHour.liquidityUsd
      }).netReturnPercent : null;
      const net6h = sixHour ? estimateCallNetReturn({
        grossReturnPercent: percentChange(sixHour.priceUsd, entryPrice),
        entryLiquidityUsd: numberValue(call.entryLiquidityUsd), exitLiquidityUsd: sixHour.liquidityUsd
      }).netReturnPercent : null;
      const net24h = estimateCallNetReturn({
        grossReturnPercent: return24h,
        entryLiquidityUsd: numberValue(call.entryLiquidityUsd), exitLiquidityUsd: twentyFourHour.liquidityUsd
      }).netReturnPercent;
      await prisma.xProfileTokenCall.update({
        where: { id: call.id },
        data: {
          return1hPercent: oneHour ? percentChange(oneHour.priceUsd, entryPrice) : null,
          return6hPercent: sixHour ? percentChange(sixHour.priceUsd, entryPrice) : null,
          return24hPercent: return24h,
          netReturn1hPercent: net1h,
          netReturn6hPercent: net6h,
          netReturn24hPercent: net24h,
          executionCostMeasurementVersion: X_CALL_EXECUTION_COST_VERSION,
          finalOutcome: net24h >= 20 ? "WIN" : net24h <= -20 ? "LOSS" : "NEUTRAL",
          evaluatedAt: new Date(),
          measurementVersion: MEASUREMENT_VERSION
        }
      });
      repaired += 1;
    }
    const timing = await xAuthorTimingService.repairHistorical(limit);
    const reputations = await xProfileReputationService.recalculateAll();
    return { callsChecked: calls.length, callsRepaired: repaired, timing, reputations };
  },

  async recalculateAll() {
    const calls = await prisma.xProfileTokenCall.findMany({
      select: { authorId: true },
      distinct: ["authorId"]
    });
    const results = [];
    for (const call of calls) results.push(await recalculateAuthor(call.authorId));
    await xAccountWatchlistService.reclassify();
    return {
      authorsRecalculated: results.length,
      belowFiveMeasuredCalls: results.filter((row) => row.measuredCallCount < 5).length,
      eligibleForPositiveCredibility: results.filter((row) => row.measuredCallCount >= 5).length,
      eligibleForStrongCredibility: results.filter((row) => row.measuredCallCount >= 10).length,
      maximumReputationScore: results.length ? Math.max(...results.map((row) => row.reputationScore)) : 0
    };
  },

  async list(limit = 50) {
    return prisma.xProfileReputation.findMany({
      orderBy: [
        { measuredCallCount: "desc" },
        { reputationScore: "desc" }
      ],
      take: limit
    });
  }
};
