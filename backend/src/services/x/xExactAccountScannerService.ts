import { env } from "../../config/env.js";
import { prisma } from "../../db/client.js";
import { dexScreenerClient } from "../../integrations/dexScreener/dexScreenerClient.js";
import { xApiClient } from "../../integrations/x/xApiClient.js";
import { logger } from "../../utils/logger.js";
import { detectCoordinatedPromotion, extractPostSignals } from "./narrativeAnalysis.js";
import { xAccountWatchlistService } from "./xAccountWatchlistService.js";
import { xCuratedIdentityService } from "./xCuratedIdentityService.js";
import { xEvidenceExperimentService } from "./xEvidenceExperimentService.js";
import { extractXPostRelationships } from "./xPostRelationshipService.js";
import { analyzePostLinks } from "./xSafeLinkService.js";
import { xUsageBudgetService } from "./xUsageBudgetService.js";
import { candidatePoolService } from "../candidatePoolService.js";
import { tokenRepository } from "../../db/repositories/tokenRepository.js";
import { pairRepository } from "../../db/repositories/pairRepository.js";

function queryFor(usernames: string[]) {
  return `(${usernames.map((value) => `from:${value.replace(/^@/, "")}`).join(" OR ")}) -is:retweet -is:reply`;
}

export const xExactAccountScannerService = {
  async run() {
    if (!env.xExactAccountScanEnabled || !xApiClient.isEnabled()) return { status: "disabled" } as const;
    await xCuratedIdentityService.resolveDue();
    const identities = await prisma.xCuratedAccountIdentity.findMany({
      where: { role: "EXACT_MINT_CANDIDATE", resolutionStatus: "VERIFIED", stableAuthorId: { not: null }, currentUsername: { not: null } },
      orderBy: { configuredUsername: "asc" }, take: 10
    });
    if (!identities.length) return { status: "skipped", reason: "No stable verified exact-mint identities." } as const;
    const latest = await prisma.$queryRaw<Array<{ startedAt: Date; newestPostId: string | null }>>`
      SELECT started_at AS "startedAt", newest_post_id AS "newestPostId" FROM x_exact_account_scans
      WHERE status='COMPLETED' ORDER BY started_at DESC LIMIT 1
    `;
    if (latest[0] && Date.now() - latest[0].startedAt.getTime() < env.xExactAccountScanIntervalHours * 3_600_000) {
      return { status: "skipped", reason: "Inside the cost-protected exact-account interval." } as const;
    }
    const query = queryFor(identities.map((row) => row.currentUsername!));
    const allowedIds = new Set(identities.map((row) => row.stableAuthorId!));
    const usageBefore = await xUsageBudgetService.status();
    const inserted = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO x_exact_account_scans(query, account_count) VALUES (${query}, ${identities.length}) RETURNING id
    `;
    const scanId = inserted[0].id;
    try {
      const response = await xApiClient.searchRecent(query, env.xExactAccountPostsPerScan, latest[0]?.newestPostId);
      const posts = (response.data ?? []).filter((post) => allowedIds.has(post.author_id));
      const users = response.includes?.users ?? [];
      const referencedPosts = response.includes?.tweets ?? [];
      await xAccountWatchlistService.recordAuthorIdentities(users);
      const exactRows = posts.map(extractPostSignals).filter((row) => row.tokenAddresses.length > 0);
      const coordinationFlags = detectCoordinatedPromotion(exactRows);
      const addresses = Array.from(new Set(exactRows.flatMap((row) => row.tokenAddresses))).slice(0, 30);
      const pairs = addresses.length
        ? await dexScreenerClient.enrichTokenBatch(env.alertChainId, addresses).catch(() => [])
        : [];
      const pairByAddress = new Map(pairs.map((pair) => [pair.tokenAddress.toLowerCase(), pair]));
      let newPosts = 0;
      let exactCalls = 0;
      let dexMatched = 0;
      for (const row of exactRows) {
        const existing = await prisma.xNarrativePost.findUnique({ where: { postId: row.post.id }, select: { postId: true } });
        const relationships = extractXPostRelationships({ post: row.post, referencedPosts, users });
        const links = analyzePostLinks(row.post.text);
        const metrics = row.post.public_metrics ?? {};
        await prisma.xNarrativePost.upsert({
          where: { postId: row.post.id },
          create: {
            postId: row.post.id, authorId: row.post.author_id, text: row.post.text, postCreatedAt: new Date(row.post.created_at),
            likeCount: metrics.like_count ?? 0, replyCount: metrics.reply_count ?? 0, repostCount: metrics.retweet_count ?? 0,
            quoteCount: metrics.quote_count ?? 0, ...relationships, ...links, coordinationFlags,
            cashtags: row.cashtags, hashtags: row.hashtags, tokenAddresses: row.tokenAddresses,
            narrativeLabels: row.narratives.map((item) => item.displayName)
          },
          update: { text: row.post.text, ...relationships, ...links, coordinationFlags, tokenAddresses: row.tokenAddresses }
        });
        if (!existing) newPosts += 1;
        for (const address of row.tokenAddresses) {
          exactCalls += 1;
          const pair = pairByAddress.get(address.toLowerCase());
          if (!pair?.priceUsd || pair.priceUsd <= 0) continue;
          dexMatched += 1;
          const detectedAt = new Date();
          const mentionedAt = new Date(row.post.created_at);
          const call = await prisma.xProfileTokenCall.upsert({
            where: { postId_tokenAddress: { postId: row.post.id, tokenAddress: address } },
            create: {
              postId: row.post.id, authorId: row.post.author_id, tokenAddress: address, tokenSymbol: pair.tokenSymbol,
              mentionedAt, observedAt: detectedAt, entryPriceUsd: pair.priceUsd, entryLiquidityUsd: pair.liquidityUsd,
              postingPriceUsd: pair.priceUsd, postingLiquidityUsd: pair.liquidityUsd, postingMarketObservedAt: detectedAt,
              postingAnchorDistanceSeconds: Math.max(0, Math.round((detectedAt.getTime() - mentionedAt.getTime()) / 1_000))
            }, update: {}
          });
          await prisma.xProfilePriceObservation.upsert({
            where: { id: call.id },
            create: { id: call.id, callId: call.id, observedAt: detectedAt, priceUsd: pair.priceUsd, liquidityUsd: pair.liquidityUsd, source: "DEXSCREENER_EXACT_ACCOUNT_DISCOVERY" },
            update: {}
          });
          await xEvidenceExperimentService.register({
            callId: call.id, postId: row.post.id, authorId: row.post.author_id, tokenAddress: address,
            tokenSymbol: pair.tokenSymbol, associationType: "EXACT_ADDRESS", postType: relationships.postType,
            mentionedAt, detectedAt, coordinated: coordinationFlags.length > 0
          });
          // One exact mint from a stable-ID watched account may enter a small
          // shadow discovery lane. It contributes no score and authorizes no
          // trade; DEX and strategy gates remain mandatory.
          const token = await tokenRepository.upsertToken(pair);
          await pairRepository.upsertPair(pair, token.id);
          await candidatePoolService.admit({
            tokenAddress: address, lane: "X_EXACT_SHADOW", source: "x_exact_account",
            metadata: { postId: row.post.id, authorId: row.post.author_id, coordinated: coordinationFlags.length > 0, strategyInfluence: false }
          });
        }
      }
      const usageAfter = await xUsageBudgetService.status();
      const cost = Math.max(0, usageAfter.estimatedCostUsd - usageBefore.estimatedCostUsd);
      await prisma.$executeRaw`
        UPDATE x_exact_account_scans SET status='COMPLETED', posts_returned=${posts.length}, new_posts=${newPosts},
          exact_calls=${exactCalls}, dex_matched=${dexMatched}, newest_post_id=${response.meta?.newest_id ?? latest[0]?.newestPostId ?? null},
          estimated_cost_usd=${cost}, finished_at=now() WHERE id=${scanId}::uuid
      `;
      return { status: "completed", postsReturned: posts.length, newPosts, exactCalls, dexMatched, estimatedCostUsd: cost } as const;
    } catch (error) {
      await prisma.$executeRaw`UPDATE x_exact_account_scans SET status='FAILED', failure_reason=${error instanceof Error ? error.message : "Unknown failure"}, finished_at=now() WHERE id=${scanId}::uuid`;
      logger.warn("[X_EXACT_ACCOUNT_SCAN_FAILED]", { error: error instanceof Error ? error.message : "Unknown failure" });
      throw error;
    }
  },

  async status() {
    const scans = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT status, account_count AS "accountCount", posts_returned AS "postsReturned", new_posts AS "newPosts",
        exact_calls AS "exactCalls", dex_matched AS "dexMatched", estimated_cost_usd::float8 AS "estimatedCostUsd",
        failure_reason AS "failureReason", started_at AS "startedAt", finished_at AS "finishedAt"
      FROM x_exact_account_scans ORDER BY started_at DESC LIMIT 20
    `;
    return { enabled: env.xExactAccountScanEnabled, intervalHours: env.xExactAccountScanIntervalHours, scans };
  }
};
