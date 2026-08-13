import { prisma } from "../../db/client.js";

export type ConvergencePost = {
  postId: string;
  authorId: string;
  text: string;
  postType: string;
  postCreatedAt: Date;
  linkDomains: string[];
  linkFingerprints: string[];
};

export type ConvergenceReputation = {
  authorId: string;
  measuredCallCount: number;
  reputationScore: number;
  watchlistGroup: string | null;
};

function normalizedText(text: string) {
  return text.toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function repeatedValues(rows: ConvergencePost[], select: (row: ConvergencePost) => string[]) {
  const authorsByValue = new Map<string, Set<string>>();
  for (const row of rows) {
    for (const value of select(row)) {
      const authors = authorsByValue.get(value) ?? new Set<string>();
      authors.add(row.authorId);
      authorsByValue.set(value, authors);
    }
  }
  return new Set(Array.from(authorsByValue.entries()).filter(([, authors]) => authors.size >= 2).map(([value]) => value));
}

function reputationWeight(reputation: ConvergenceReputation | undefined) {
  if (!reputation || reputation.measuredCallCount < 5) return 0.5;
  if (reputation.watchlistGroup === "LATE_OR_RISKY") return 0.15;
  const measuredWeight = Math.min(1, reputation.measuredCallCount / 10);
  return 0.5 * (1 - measuredWeight) + Math.max(0.1, Math.min(1, reputation.reputationScore / 100)) * measuredWeight;
}

export function calculateIndependentConvergence(input: {
  posts: ConvergencePost[];
  reputations: ConvergenceReputation[];
  breakoutAt?: Date | null;
}) {
  const sorted = [...input.posts].sort((a, b) => a.postCreatedAt.getTime() - b.postCreatedAt.getTime());
  const originals = sorted.filter((post) => post.postType === "ORIGINAL");
  const onePerAuthor = Array.from(new Map(originals.map((post) => [post.authorId, post])).values());
  const repeatedTexts = repeatedValues(onePerAuthor, (row) => {
    const value = normalizedText(row.text);
    return value.length >= 20 ? [value] : [];
  });
  const repeatedFingerprints = repeatedValues(onePerAuthor, (row) => row.linkFingerprints);
  const repeatedDomains = repeatedValues(onePerAuthor, (row) => row.linkDomains);
  const reputationByAuthor = new Map(input.reputations.map((row) => [row.authorId, row]));
  const independentAuthorIds: string[] = [];
  let weightedSum = 0;
  let duplicateTextPenalty = 0;
  let sharedLinkPenalty = 0;

  for (const post of onePerAuthor) {
    const copied = repeatedTexts.has(normalizedText(post.text));
    const sharedExactLink = post.linkFingerprints.some((value) => repeatedFingerprints.has(value));
    const sharedDomain = post.linkDomains.some((value) => repeatedDomains.has(value));
    const independenceMultiplier = copied ? 0.25 : sharedExactLink ? 0.4 : sharedDomain ? 0.75 : 1;
    if (copied) duplicateTextPenalty += 0.75;
    if (sharedExactLink || sharedDomain) sharedLinkPenalty += sharedExactLink ? 0.6 : 0.25;
    if (independenceMultiplier >= 0.75) independentAuthorIds.push(post.authorId);
    weightedSum += reputationWeight(reputationByAuthor.get(post.authorId)) * independenceMultiplier;
  }

  const start = sorted[0]?.postCreatedAt ?? new Date(0);
  const end = sorted.at(-1)?.postCreatedAt ?? start;
  const distanceToBreakoutMinutes = input.breakoutAt
    ? (end.getTime() - input.breakoutAt.getTime()) / 60_000
    : null;
  const relativeToBreakout = distanceToBreakoutMinutes === null ? "UNKNOWN" :
    Math.abs(distanceToBreakoutMinutes) <= 5 ? "AT_BREAKOUT" :
    distanceToBreakoutMinutes < 0 ? "BEFORE_BREAKOUT" : "AFTER_BREAKOUT";
  const uniqueAuthorCount = new Set(sorted.map((post) => post.authorId)).size;
  const score = Math.max(0, Math.min(100,
    independentAuthorIds.length * 20 + weightedSum * 20 - duplicateTextPenalty * 10 - sharedLinkPenalty * 8
  ));
  const evidenceFlags = [
    ...(repeatedTexts.size ? ["duplicate_text_detected"] : []),
    ...(repeatedFingerprints.size ? ["shared_exact_link_detected"] : []),
    ...(repeatedDomains.size ? ["repeated_link_domain_detected"] : []),
    ...(sorted.some((post) => post.postType === "QUOTE" || post.postType === "REPLY") ? ["quotes_or_replies_excluded"] : []),
    "shadow_evidence_only"
  ];
  return {
    windowStartedAt: start,
    windowEndedAt: end,
    windowMinutes: Math.max(0, Math.ceil((end.getTime() - start.getTime()) / 60_000)),
    mentionCount: sorted.length,
    uniqueAuthorCount,
    independentAuthorCount: independentAuthorIds.length,
    excludedReplyQuoteCount: sorted.filter((post) => post.postType === "QUOTE" || post.postType === "REPLY").length,
    duplicateTextPenalty,
    sharedLinkPenalty,
    reputationWeightedScore: weightedSum,
    convergenceScore: score,
    relativeToBreakout,
    authorIds: Array.from(new Set(sorted.map((post) => post.authorId))),
    independentAuthorIds,
    postIds: sorted.map((post) => post.postId),
    repeatedLinkDomains: Array.from(repeatedDomains),
    evidenceFlags
  };
}

export const xIndependentConvergenceService = {
  async recordForExactMints(tokenAddresses: string[]) {
    let recorded = 0;
    for (const tokenAddress of Array.from(new Set(tokenAddresses))) {
      const newest = await prisma.xNarrativePost.findFirst({
        where: { tokenAddresses: { has: tokenAddress } }, orderBy: { postCreatedAt: "desc" }
      });
      if (!newest) continue;
      const windowStart = new Date(newest.postCreatedAt.getTime() - 60 * 60_000);
      const posts = await prisma.xNarrativePost.findMany({
        where: { tokenAddresses: { has: tokenAddress }, postCreatedAt: { gte: windowStart, lte: newest.postCreatedAt } },
        orderBy: { postCreatedAt: "asc" }
      });
      const authorIds = Array.from(new Set(posts.map((post) => post.authorId)));
      const reputations = await prisma.xProfileReputation.findMany({ where: { authorId: { in: authorIds } } });
      const calls = await prisma.xProfileTokenCall.findMany({
        where: { tokenAddress, postId: { in: posts.map((post) => post.postId) }, minutesToBreakout: { not: null } },
        select: { mentionedAt: true, minutesToBreakout: true }
      });
      const breakoutTimes = calls.map((call) => new Date(call.mentionedAt.getTime() + (call.minutesToBreakout ?? 0) * 60_000));
      const result = calculateIndependentConvergence({
        posts,
        reputations,
        breakoutAt: breakoutTimes.length ? new Date(Math.min(...breakoutTimes.map((date) => date.getTime()))) : null
      });
      if (result.independentAuthorCount < 2) continue;
      await prisma.xTokenConvergenceObservation.upsert({
        where: { tokenAddress_windowEndedAt: { tokenAddress, windowEndedAt: result.windowEndedAt } },
        create: { tokenAddress, ...result },
        update: result
      });
      recorded += 1;
    }
    return { evaluatedExactMints: new Set(tokenAddresses).size, recorded };
  }
};

