import { prisma } from "../../db/client.js";
import {
  curatedAccountByUsername,
  rotatingCuratedAccounts,
  X_CURATED_ACCOUNTS
} from "./xCuratedAccountWatchlist.js";

export type XWatchlistGroup = "PROVEN" | "LEARNING" | "LATE_OR_RISKY";

export function classifyXAccount(input: {
  measuredCallCount: number;
  winningCallCount: number;
  losingCallCount: number;
  accuracyPercent: number;
  averageReturn24h: number;
  reputationScore: number;
  peakAdjacentCount: number;
  rugExposureCount: number;
  coordinatedPromotionCount: number;
}): { group: XWatchlistGroup; reason: string } {
  const riskEvidence = input.peakAdjacentCount + input.rugExposureCount + input.coordinatedPromotionCount;
  const repeatedlyPoor = input.measuredCallCount >= 5 && (
    input.averageReturn24h <= -10 ||
    input.accuracyPercent < 30 ||
    input.losingCallCount >= input.winningCallCount * 2
  );
  if (riskEvidence >= 2 || repeatedlyPoor) {
    return {
      group: "LATE_OR_RISKY",
      reason: riskEvidence >= 2
        ? `${riskEvidence} measured peak/rug/coordination risk events.`
        : `Measured calls show weak timing or outcomes (${input.measuredCallCount} calls, ${input.averageReturn24h.toFixed(1)}% average 24h return).`
    };
  }
  if (
    input.measuredCallCount >= 10 &&
    input.reputationScore >= 65 &&
    input.averageReturn24h > 0 &&
    input.accuracyPercent >= 50 &&
    riskEvidence === 0
  ) {
    return {
      group: "PROVEN",
      reason: `${input.measuredCallCount} measured calls with ${input.accuracyPercent.toFixed(1)}% accuracy and ${input.averageReturn24h.toFixed(1)}% average 24h return.`
    };
  }
  return {
    group: "LEARNING",
    reason: `${input.measuredCallCount}/10 measured calls toward proven status; evidence collection only.`
  };
}

function cleanUsername(value: string) {
  return value.replace(/^@/, "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 15);
}

export const xAccountWatchlistService = {
  async recordAuthorIdentities(users: Array<{ id: string; username: string }>) {
    for (const user of users) {
      const username = cleanUsername(user.username);
      if (!username) continue;
      const curated = curatedAccountByUsername(username);
      await prisma.xProfileReputation.upsert({
        where: { authorId: user.id },
        create: {
          authorId: user.id,
          username,
          watchlistGroup: curated ? "LEARNING" : null,
          watchlistRole: curated?.role ?? "DISCOVERED_CHALLENGER",
          watchlistOrigin: curated ? "HANDPICKED" : "DISCOVERED",
          watchlistReason: curated ? "Handpicked candidate; evidence collection only." : null
        },
        update: {
          username,
          lastSeenAt: new Date(),
          ...(curated ? { watchlistRole: curated.role, watchlistOrigin: "HANDPICKED" } : {})
        }
      });
    }
  },

  async reclassify() {
    const profiles = await prisma.xProfileReputation.findMany();
    const counts: Record<XWatchlistGroup, number> = { PROVEN: 0, LEARNING: 0, LATE_OR_RISKY: 0 };
    for (const profile of profiles) {
      const classification = classifyXAccount({
        measuredCallCount: profile.measuredCallCount,
        winningCallCount: profile.winningCallCount,
        losingCallCount: profile.losingCallCount,
        accuracyPercent: Number(profile.accuracyPercent),
        averageReturn24h: Number(profile.averageReturn24h),
        reputationScore: profile.reputationScore,
        peakAdjacentCount: profile.peakAdjacentCount,
        rugExposureCount: profile.rugExposureCount,
        coordinatedPromotionCount: profile.coordinatedPromotionCount
      });
      counts[classification.group] += 1;
      await prisma.xProfileReputation.update({
        where: { id: profile.id },
        data: {
          watchlistGroup: classification.group,
          watchlistReason: classification.reason,
          watchlistClassifiedAt: new Date()
        }
      });
    }
    return counts;
  },

  async monitoredUsernames(limit = 12, scanIndex = 0) {
    const verifiedIdentities = await prisma.xCuratedAccountIdentity.findMany({
      where: { resolutionStatus: "VERIFIED", stableAuthorId: { not: null } }
    });
    const profiles = await prisma.xProfileReputation.findMany({
      where: { authorId: { in: verifiedIdentities.flatMap((row) => row.stableAuthorId ? [row.stableAuthorId] : []) } }
    });
    const profileByAuthor = new Map(profiles.map((profile) => [profile.authorId, profile]));
    const verifiedNames = new Set(verifiedIdentities.map((row) => row.configuredUsername.toLowerCase()));
    const eligibleConfigured = (username: string) => {
      const identity = verifiedIdentities.find((row) => row.configuredUsername === username.toLowerCase());
      const profile = identity?.stableAuthorId ? profileByAuthor.get(identity.stableAuthorId) : null;
      return Boolean(identity) && profile?.watchlistGroup !== "LATE_OR_RISKY";
    };
    const promoted = verifiedIdentities.flatMap((identity) => {
      if (identity.role !== "DISCOVERED_CHALLENGER" || !identity.stableAuthorId) return [];
      const profile = profileByAuthor.get(identity.stableAuthorId);
      if (profile?.watchlistGroup !== "PROVEN") return [];
      const role = profile.authorTimingClassification === "EARLY_DISCOVERY"
        ? "EXACT_MINT_CANDIDATE" as const
        : profile.authorTimingClassification === "BREAKOUT_CONFIRMATION"
          ? "NARRATIVE_CONFIRMATION" as const
          : null;
      return role ? [{ username: identity.currentUsername ?? identity.configuredUsername, role }] : [];
    });
    const exact = [
      ...promoted.filter((account) => account.role === "EXACT_MINT_CANDIDATE"),
      ...rotatingCuratedAccounts("EXACT_MINT_CANDIDATE", 10, scanIndex, 6)
        .filter((account) => verifiedNames.has(account.username.toLowerCase()) && eligibleConfigured(account.username))
    ].filter((account, index, rows) => rows.findIndex((row) => row.username.toLowerCase() === account.username.toLowerCase()) === index).slice(0, 6);
    const narrative = [
      ...promoted.filter((account) => account.role === "NARRATIVE_CONFIRMATION"),
      ...rotatingCuratedAccounts("NARRATIVE_CONFIRMATION", 10, scanIndex, 4)
        .filter((account) => verifiedNames.has(account.username.toLowerCase()) && eligibleConfigured(account.username))
    ].filter((account, index, rows) => rows.findIndex((row) => row.username.toLowerCase() === account.username.toLowerCase()) === index).slice(0, 4);
    const challenger = rotatingCuratedAccounts("DISCOVERED_CHALLENGER", 20, scanIndex, 2)
      .filter((account) => verifiedNames.has(account.username.toLowerCase()) && eligibleConfigured(account.username) &&
        !promoted.some((row) => row.username.toLowerCase() === account.username.toLowerCase())).slice(0, 2);
    const curated = [...exact, ...narrative, ...challenger].slice(0, limit);
    const curatedNames = new Set(X_CURATED_ACCOUNTS.map((account) => account.username.toLowerCase()));
    const remaining = Math.max(0, limit - curated.length);
    const rows = await prisma.xProfileReputation.findMany({
      where: {
        username: { not: null },
        watchlistGroup: { in: ["PROVEN", "LEARNING", "LATE_OR_RISKY"] }
      },
      orderBy: [
        { measuredCallCount: "desc" },
        { reputationScore: "desc" },
        { lastSeenAt: "desc" }
      ],
      take: Math.max(10, Math.min(40, remaining + X_CURATED_ACCOUNTS.length))
    });
    const discovered = rows.filter((row) => row.username && !curatedNames.has(row.username.toLowerCase()))
      .slice(0, remaining)
      .map((row) => ({
      authorId: row.authorId,
      username: row.username!,
      group: row.watchlistGroup as XWatchlistGroup,
      role: row.watchlistRole ?? "DISCOVERED_CHALLENGER",
      origin: row.watchlistOrigin ?? "DISCOVERED",
      evidenceOnly: true
    }));
    return [
      ...curated.map((account) => ({
        authorId: verifiedIdentities.find((identity) =>
          identity.configuredUsername === account.username.toLowerCase() ||
          identity.currentUsername?.toLowerCase() === account.username.toLowerCase()
        )?.stableAuthorId ?? null,
        username: verifiedIdentities.find((identity) =>
          identity.configuredUsername === account.username.toLowerCase() ||
          identity.currentUsername?.toLowerCase() === account.username.toLowerCase()
        )?.currentUsername ?? account.username,
        group: "LEARNING" as XWatchlistGroup,
        role: account.role,
        origin: "HANDPICKED",
        evidenceOnly: true
      })),
      ...discovered
    ];
  },

  async counts() {
    const rows = await prisma.xProfileReputation.groupBy({
      by: ["watchlistGroup"],
      where: { watchlistGroup: { not: null } },
      _count: { _all: true }
    });
    return {
      byEvidenceGroup: Object.fromEntries(rows.map((row) => [row.watchlistGroup, row._count._all])),
      curatedConfigured: X_CURATED_ACCOUNTS.length,
      exactMintCandidatesConfigured: X_CURATED_ACCOUNTS.filter((row) => row.role === "EXACT_MINT_CANDIDATE").length,
      narrativeConfirmationConfigured: X_CURATED_ACCOUNTS.filter((row) => row.role === "NARRATIVE_CONFIRMATION").length,
      discoveredChallengersConfigured: X_CURATED_ACCOUNTS.filter((row) => row.role === "DISCOVERED_CHALLENGER").length
    };
  }
};
