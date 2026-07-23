import { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { prisma } from "../../db/client.js";
import { pairRepository } from "../../db/repositories/pairRepository.js";
import { tokenRepository } from "../../db/repositories/tokenRepository.js";
import { dexScreenerClient } from "../../integrations/dexScreener/dexScreenerClient.js";
import { normalizeDexPair } from "../../integrations/dexScreener/dexScreenerNormalizer.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { xApiClient } from "../../integrations/x/xApiClient.js";
import { logger } from "../../utils/logger.js";
import { groupNarratives, narrativeCountQuery } from "./narrativeAnalysis.js";
import { xProfileReputationService } from "./xProfileReputationService.js";
import { xUsageBudgetService } from "./xUsageBudgetService.js";

const DISCOVERY_QUERY = '(solana OR $SOL) (memecoin OR "meme coin" OR pumpfun OR "pump.fun") lang:en -is:retweet -is:reply';

type Candidate = {
  tokenAddress: string;
  symbol: string;
  name: string;
  pairAddress: string;
  dexScreenerUrl: string | null;
  priceUsd: number | null;
  marketCap: number | null;
  liquidityUsd: number | null;
  volume1h: number;
  buys5m: number;
  sells5m: number;
  pairAgeMinutes: number | null;
  scamFlags: string[];
  passedBasicChecks: boolean;
};

function candidateFromPair(pair: NormalizedDexPair): Candidate {
  const ageMinutes = pair.pairCreatedAt ? Math.max(0, Math.floor((Date.now() - pair.pairCreatedAt.getTime()) / 60_000)) : null;
  const scamFlags: string[] = [];
  if ((pair.liquidityUsd ?? 0) < 10_000) scamFlags.push("liquidity_below_$10k");
  if ((pair.marketCap ?? pair.fdv ?? 0) < 25_000) scamFlags.push("market_cap_below_$25k");
  if (pair.sells5m > pair.buys5m * 2 && pair.sells5m >= 5) scamFlags.push("heavy_recent_selling");
  if (!pair.websiteUrl && !pair.twitterUrl && !pair.telegramUrl) scamFlags.push("no_project_links");
  if (ageMinutes !== null && ageMinutes < 5) scamFlags.push("extremely_new_pair");
  return {
    tokenAddress: pair.tokenAddress,
    symbol: pair.tokenSymbol,
    name: pair.tokenName,
    pairAddress: pair.pairAddress,
    dexScreenerUrl: pair.dexScreenerUrl ?? null,
    priceUsd: pair.priceUsd,
    marketCap: pair.marketCap ?? pair.fdv,
    liquidityUsd: pair.liquidityUsd,
    volume1h: pair.volume1h,
    buys5m: pair.buys5m,
    sells5m: pair.sells5m,
    pairAgeMinutes: ageMinutes,
    scamFlags,
    passedBasicChecks: scamFlags.length === 0
  };
}

function uniqueCandidates(candidates: Candidate[]) {
  const byAddress = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const current = byAddress.get(candidate.tokenAddress.toLowerCase());
    if (!current || (candidate.liquidityUsd ?? 0) > (current.liquidityUsd ?? 0)) {
      byAddress.set(candidate.tokenAddress.toLowerCase(), candidate);
    }
  }
  return Array.from(byAddress.values());
}

async function resolveCandidates(symbols: string[], addresses: string[]) {
  const candidates: Candidate[] = [];
  const persistIfQualified = async (pair: NormalizedDexPair) => {
    const candidate = candidateFromPair(pair);
    candidates.push(candidate);
    if (!candidate.passedBasicChecks) return;
    const token = await tokenRepository.upsertToken(pair);
    await pairRepository.upsertPair(pair, token.id);
  };
  if (addresses.length) {
    const pairs = await dexScreenerClient.enrichTokenBatch("solana", addresses.slice(0, 10)).catch(() => []);
    for (const pair of pairs) await persistIfQualified(pair);
  }
  for (const symbol of symbols.slice(0, 8)) {
    const pairs = await dexScreenerClient.searchPairs(`${symbol} solana`).catch(() => []);
    const exact = pairs
      .filter((pair) => pair.chainId === "solana" && pair.baseToken.symbol.toLowerCase() === symbol.toLowerCase())
      .map(normalizeDexPair)
      .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0));
    if (exact[0]) await persistIfQualified(exact[0]);
  }
  return uniqueCandidates(candidates);
}

function scoreNarrative(input: {
  mentionCount: number;
  uniqueAuthorCount: number;
  engagementCount: number;
  recentPostCount: number | null;
  candidates: Candidate[];
}) {
  const bestCandidate = input.candidates.find((candidate) => candidate.passedBasicChecks);
  const authorDiversity = input.mentionCount ? input.uniqueAuthorCount / input.mentionCount : 0;
  const score = Math.round(Math.max(0, Math.min(100,
    Math.min(20, input.mentionCount * 4) +
    Math.min(25, input.uniqueAuthorCount * 6) +
    Math.min(15, Math.log10(input.engagementCount + 1) * 8) +
    Math.min(15, Math.log10((input.recentPostCount ?? 0) + 1) * 5) +
    (bestCandidate ? 25 : 0) -
    (authorDiversity < 0.5 && input.mentionCount >= 3 ? 15 : 0)
  )));
  const reasons = [
    `${input.mentionCount} sampled mentions from ${input.uniqueAuthorCount} unique authors.`,
    input.recentPostCount === null ? "No paid mention-count result was available." : `${input.recentPostCount} matching posts in X recent counts.`,
    bestCandidate ? `DEX Screener found a basic-check candidate: $${bestCandidate.symbol}.` : "No associated token passed basic DEX checks."
  ];
  return { score, reasons };
}

export const xNarrativeScannerService = {
  async run(options: { force?: boolean } = {}) {
    if (!xApiClient.isEnabled()) {
      return { status: "disabled", reason: "X narrative scanning is disabled or the Bearer Token is missing." };
    }
    const latest = await prisma.xNarrativeScan.findFirst({
      where: { status: "COMPLETED" },
      orderBy: { startedAt: "desc" }
    });
    const minimumGapMs = Math.max(1, env.xNarrativeScanIntervalHours) * 3_600_000;
    if (!options.force && latest && Date.now() - latest.startedAt.getTime() < minimumGapMs) {
      return { status: "skipped", reason: "A cost-protected narrative scan already completed within the configured interval.", latestScanId: latest.id };
    }

    const scan = await prisma.xNarrativeScan.create({ data: { query: DISCOVERY_QUERY } });
    try {
      const response = await xApiClient.searchRecent(DISCOVERY_QUERY, env.xNarrativePostsPerScan);
      const posts = response.data ?? [];
      const { extracted, narratives } = groupNarratives(posts);

      for (const row of extracted) {
        const metrics = row.post.public_metrics ?? {};
        await prisma.xNarrativePost.upsert({
          where: { postId: row.post.id },
          create: {
            postId: row.post.id,
            authorId: row.post.author_id,
            text: row.post.text,
            postCreatedAt: new Date(row.post.created_at),
            likeCount: metrics.like_count ?? 0,
            replyCount: metrics.reply_count ?? 0,
            repostCount: metrics.retweet_count ?? 0,
            quoteCount: metrics.quote_count ?? 0,
            cashtags: row.cashtags,
            hashtags: row.hashtags,
            tokenAddresses: row.tokenAddresses,
            narrativeLabels: row.narratives.map((item) => item.displayName)
          },
          update: {
            likeCount: metrics.like_count ?? 0,
            replyCount: metrics.reply_count ?? 0,
            repostCount: metrics.retweet_count ?? 0,
            quoteCount: metrics.quote_count ?? 0
          }
        });
      }

      const topNarratives = narratives.slice(0, 12);
      const countResults = new Map<string, number | null>();
      for (const narrative of topNarratives.slice(0, env.xNarrativeCountsPerScan)) {
        const count = await xApiClient.countRecent(narrativeCountQuery(narrative.displayName, narrative.category))
          .then((result) => result.meta?.total_tweet_count ?? result.data?.reduce((sum, row) => sum + row.tweet_count, 0) ?? 0)
          .catch((error) => {
            logger.warn("[X_NARRATIVE_COUNT_FAILED]", {
              narrative: narrative.displayName,
              error: error instanceof Error ? error.message : "Unknown X counts error"
            });
            return null;
          });
        countResults.set(narrative.key, count);
      }

      let candidateCount = 0;
      for (const narrative of topNarratives) {
        const candidates = await resolveCandidates(narrative.cashtags, narrative.tokenAddresses);
        candidateCount += candidates.length;
        const recentPostCount = countResults.get(narrative.key) ?? null;
        const scored = scoreNarrative({ ...narrative, recentPostCount, candidates });
        const scamFlags = Array.from(new Set([
          ...(narrative.uniqueAuthorCount < 2 && narrative.mentionCount >= 2 ? ["low_author_diversity"] : []),
          ...candidates.flatMap((candidate) => candidate.scamFlags)
        ]));
        await prisma.xNarrativeSnapshot.create({
          data: {
            scanId: scan.id,
            narrativeKey: narrative.key,
            displayName: narrative.displayName,
            category: narrative.category,
            mentionCount: narrative.mentionCount,
            uniqueAuthorCount: narrative.uniqueAuthorCount,
            engagementCount: narrative.engagementCount,
            recentPostCount,
            score: scored.score,
            cashtags: narrative.cashtags,
            tokenAddresses: Array.from(new Set([
              ...narrative.tokenAddresses,
              ...candidates.map((candidate) => candidate.tokenAddress)
            ])),
            candidateDataJson: candidates as unknown as Prisma.InputJsonValue,
            reasons: scored.reasons,
            scamFlags
          }
        });

        for (const row of narrative.posts) {
          const matchingCandidates = candidates.filter((candidate) => (
            row.tokenAddresses.some((address) => address.toLowerCase() === candidate.tokenAddress.toLowerCase()) ||
            row.cashtags.some((symbol) => symbol.toLowerCase() === candidate.symbol.toLowerCase())
          ));
          for (const candidate of matchingCandidates) {
            await prisma.xProfileTokenCall.upsert({
              where: { postId_tokenAddress: { postId: row.post.id, tokenAddress: candidate.tokenAddress } },
              create: {
                postId: row.post.id,
                authorId: row.post.author_id,
                tokenAddress: candidate.tokenAddress,
                tokenSymbol: candidate.symbol,
                mentionedAt: new Date(row.post.created_at),
                entryPriceUsd: candidate.priceUsd,
                entryLiquidityUsd: candidate.liquidityUsd
              },
              update: {}
            });
          }
        }
      }

      const usage = await xUsageBudgetService.recordScan();
      const finished = await prisma.xNarrativeScan.update({
        where: { id: scan.id },
        data: {
          status: "COMPLETED",
          postCount: posts.length,
          narrativeCount: topNarratives.length,
          candidateCount,
          estimatedCostUsd: usage.estimatedCostUsd,
          finishedAt: new Date(),
          notes: "Narrative discovery only. DEX candidates still require the normal buy strategy and risk checks."
        },
        include: { narratives: { orderBy: { score: "desc" } } }
      });
      logger.info("[X_NARRATIVE_SCAN_COMPLETED]", {
        scanId: scan.id,
        posts: posts.length,
        narratives: topNarratives.length,
        candidates: candidateCount
      });
      return { status: "completed", scan: finished };
    } catch (error) {
      await prisma.xNarrativeScan.update({
        where: { id: scan.id },
        data: {
          status: "FAILED",
          finishedAt: new Date(),
          notes: error instanceof Error ? error.message : "Unknown X narrative scan failure"
        }
      });
      throw error;
    }
  },

  async status() {
    const [usage, latestScan, narrativeCount, profileCount] = await Promise.all([
      xUsageBudgetService.status(),
      prisma.xNarrativeScan.findFirst({ orderBy: { startedAt: "desc" } }),
      prisma.xNarrativeSnapshot.count(),
      prisma.xProfileReputation.count()
    ]);
    return {
      configured: xApiClient.isConfigured(),
      enabled: xApiClient.isEnabled(),
      scanIntervalHours: env.xNarrativeScanIntervalHours,
      postsPerScan: env.xNarrativePostsPerScan,
      countsPerScan: env.xNarrativeCountsPerScan,
      usage,
      latestScan,
      narrativeCount,
      measuredProfileCount: profileCount
    };
  },

  async narratives(limit = 50) {
    const latest = await prisma.xNarrativeScan.findFirst({
      where: { status: "COMPLETED" },
      orderBy: { startedAt: "desc" }
    });
    if (!latest) return [];
    return prisma.xNarrativeSnapshot.findMany({
      where: { scanId: latest.id },
      orderBy: [{ score: "desc" }, { uniqueAuthorCount: "desc" }],
      take: limit
    });
  },

  async profiles(limit = 50) {
    return xProfileReputationService.list(limit);
  }
};
