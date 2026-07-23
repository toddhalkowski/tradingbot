import { prisma } from "../../db/client.js";
import { dexScreenerClient } from "../../integrations/dexScreener/dexScreenerClient.js";
import { logger } from "../../utils/logger.js";

function numberValue(value: { toString(): string } | number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

function percentChange(current: number, entry: number) {
  return entry > 0 ? ((current - entry) / entry) * 100 : 0;
}

export const xProfileReputationService = {
  async evaluatePendingCalls(limit = 40) {
    const now = Date.now();
    const calls = await prisma.xProfileTokenCall.findMany({
      where: {
        mentionedAt: { lte: new Date(now - 60 * 60_000) },
        OR: [
          { return1hPercent: null },
          { return6hPercent: null },
          { return24hPercent: null }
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
        const entryPrice = numberValue(call.entryPriceUsd);
        if (!pair?.priceUsd || !entryPrice) continue;
        const ageHours = (now - call.mentionedAt.getTime()) / 3_600_000;
        const result = percentChange(pair.priceUsd, entryPrice);
        const update: {
          return1hPercent?: number;
          return6hPercent?: number;
          return24hPercent?: number;
          finalOutcome?: string;
          evaluatedAt?: Date;
        } = {};
        if (ageHours >= 1 && call.return1hPercent === null) update.return1hPercent = result;
        if (ageHours >= 6 && call.return6hPercent === null) update.return6hPercent = result;
        if (ageHours >= 24 && call.return24hPercent === null) {
          update.return24hPercent = result;
          update.finalOutcome = result >= 20 ? "WIN" : result <= -20 ? "LOSS" : "NEUTRAL";
          update.evaluatedAt = new Date();
        }
        if (Object.keys(update).length) {
          await prisma.xProfileTokenCall.update({ where: { id: call.id }, data: update });
          evaluated += 1;
          touchedAuthors.add(call.authorId);
        }
      } catch (error) {
        logger.warn("[X_PROFILE_CALL_EVALUATION_FAILED]", {
          callId: call.id,
          error: error instanceof Error ? error.message : "Unknown profile call evaluation error"
        });
      }
    }

    for (const authorId of touchedAuthors) {
      const [postCount, measured] = await Promise.all([
        prisma.xNarrativePost.count({ where: { authorId } }),
        prisma.xProfileTokenCall.findMany({
          where: { authorId, finalOutcome: { not: null } },
          select: { finalOutcome: true, return24hPercent: true }
        })
      ]);
      const wins = measured.filter((call) => call.finalOutcome === "WIN").length;
      const losses = measured.filter((call) => call.finalOutcome === "LOSS").length;
      const accuracy = measured.length ? (wins / measured.length) * 100 : 0;
      const averageReturn = measured.length
        ? measured.reduce((sum, call) => sum + (numberValue(call.return24hPercent) ?? 0), 0) / measured.length
        : 0;
      const reputationScore = Math.max(0, Math.min(100, Math.round(
        accuracy * 0.65 +
        Math.max(-20, Math.min(20, averageReturn)) * 0.5 +
        Math.min(20, measured.length * 2)
      )));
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
          reputationScore
        },
        update: {
          observedPostCount: postCount,
          measuredCallCount: measured.length,
          winningCallCount: wins,
          losingCallCount: losses,
          accuracyPercent: accuracy,
          averageReturn24h: averageReturn,
          reputationScore,
          lastSeenAt: new Date()
        }
      });
    }
    return { checked: calls.length, evaluated, profilesUpdated: touchedAuthors.size };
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
