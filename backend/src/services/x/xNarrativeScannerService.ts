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
import {
  detectCoordinatedPromotion,
  exactTokenEvidence,
  groupNarratives,
  narrativeCountQuery
} from "./narrativeAnalysis.js";
import { xProfileReputationService } from "./xProfileReputationService.js";
import { narrativeCandidatePolicyService } from "../narrativeCandidatePolicyService.js";
import { xUsageBudgetService } from "./xUsageBudgetService.js";
import type { XPost } from "../../integrations/x/xApiTypes.js";
import { xAccountWatchlistService } from "./xAccountWatchlistService.js";
import { extractXPostRelationships } from "./xPostRelationshipService.js";
import { analyzePostLinks } from "./xSafeLinkService.js";
import { xIndependentConvergenceService } from "./xIndependentConvergenceService.js";
import { xCuratedIdentityService } from "./xCuratedIdentityService.js";
import { xEvidenceExperimentService } from "./xEvidenceExperimentService.js";
import { xExactAccountScannerService } from "./xExactAccountScannerService.js";

export const X_BROAD_DISCOVERY_QUERIES = [
  '(solana OR $SOL) (memecoin OR "meme coin" OR pumpfun OR "pump.fun") lang:en -is:retweet -is:reply',
  '(solana OR $SOL) ("community takeover" OR CTO OR "fair launch" OR "stealth launch") (memecoin OR "meme coin") lang:en -is:retweet -is:reply',
];

export const X_EXACT_DISCOVERY_QUERIES = [
  '(solana OR pumpfun OR "pump.fun") ("contract address" OR "CA:" OR "token launch") lang:en -is:retweet -is:reply',
  '(solana OR pumpfun) ("early call" OR "called this" OR breakout OR trending) (memecoin OR "meme coin") lang:en -is:retweet -is:reply'
] as const;

export const X_DISCOVERY_QUERIES = [
  ...X_BROAD_DISCOVERY_QUERIES,
  ...X_EXACT_DISCOVERY_QUERIES
] as const;

export function xDiscoveryQueryForScan(completedScanCount: number) {
  return X_DISCOVERY_QUERIES[Math.max(0, completedScanCount) % X_DISCOVERY_QUERIES.length];
}

export function xDiscoveryQueriesForScan(completedScanCount: number) {
  const index = Math.max(0, completedScanCount);
  return {
    broad: X_BROAD_DISCOVERY_QUERIES[index % X_BROAD_DISCOVERY_QUERIES.length],
    exact: X_EXACT_DISCOVERY_QUERIES[index % X_EXACT_DISCOVERY_QUERIES.length]
  };
}

export function augmentWithWatchlistAuthors(baseQuery: string, usernames: string[]) {
  const authors = Array.from(new Set(usernames
    .map((value) => value.replace(/^@/, "").replace(/[^A-Za-z0-9_]/g, ""))
    .filter(Boolean)))
    .slice(0, 12);
  if (!authors.length) return baseQuery;
  const discoveryClause = baseQuery.replace(/\s+lang:en.*$/i, "").trim();
  return `(((${discoveryClause}) -is:reply) OR (${authors.map((author) => `from:${author}`).join(" OR ")})) lang:en -is:retweet`;
}

type DexFinalist = { tokenAddress: string; symbol: string };

export function buildDexFinalistQuery(finalists: DexFinalist[]) {
  const exactTerms = finalists.slice(0, 4).flatMap((row) => [
    `"${row.tokenAddress}"`,
    ...(row.symbol && /^[A-Za-z][A-Za-z0-9]{1,9}$/.test(row.symbol) ? [`$${row.symbol}`] : [])
  ]);
  if (!exactTerms.length) return null;
  return `(${Array.from(new Set(exactTerms)).join(" OR ")}) (solana OR pumpfun OR "pump.fun") lang:en -is:retweet -is:reply`;
}

export function narrativeFreshness(posts: Array<{ post: XPost }>, nowMs = Date.now()) {
  const agesHours = posts
    .map((row) => Math.max(0, (nowMs - new Date(row.post.created_at).getTime()) / 3_600_000))
    .filter(Number.isFinite);
  const within3h = agesHours.filter((age) => age <= 3).length;
  const within6h = agesHours.filter((age) => age <= 6).length;
  const within12h = agesHours.filter((age) => age <= 12).length;
  const weightedMentions = agesHours.reduce((sum, age) => sum + (
    age <= 3 ? 1 : age <= 6 ? 0.7 : age <= 12 ? 0.3 : 0
  ), 0);
  const ratio = agesHours.length ? weightedMentions / agesHours.length : 0;
  const scoreAdjustment = ratio >= 0.8 ? 8 : ratio >= 0.55 ? 4 : ratio < 0.3 ? -8 : 0;
  return { within3h, within6h, within12h, weightedMentions, ratio, scoreAdjustment };
}

async function dexFinalistsForX(limit = 4): Promise<DexFinalist[]> {
  return prisma.$queryRaw<DexFinalist[]>`
    SELECT DISTINCT ON (token.token_address)
      token.token_address AS "tokenAddress", token.symbol
    FROM tokens token
    JOIN dex_pairs pair ON pair.token_id = token.id
    WHERE token.created_at >= now() - interval '24 hours'
      AND pair.pair_created_at >= now() - interval '24 hours'
      AND COALESCE(pair.market_cap, pair.fdv, 0) BETWEEN ${env.minMarketCapUsd} AND ${env.maxBuyMarketCapUsd}
      AND COALESCE(pair.liquidity_usd, 0) >= ${env.minLiquidityUsd}
      AND COALESCE(pair.volume_5m, 0) >= ${env.minVolume5mUsd}
      AND COALESCE(pair.buys_5m, 0) + COALESCE(pair.sells_5m, 0) >= ${env.min5mTxns}
      AND COALESCE(pair.price_change_5m, 0) > -12
      AND COALESCE(pair.price_change_5m, 0) <= 80
      AND NOT EXISTS (
        SELECT 1 FROM x_narrative_snapshots snapshot
        WHERE snapshot.created_at >= now() - interval '12 hours'
          AND token.token_address = ANY(snapshot.token_addresses)
      )
    ORDER BY token.token_address, pair.volume_5m DESC, pair.updated_at DESC
    LIMIT ${limit}
  `;
}

function candidateRows(value: Prisma.JsonValue): Array<{ tokenAddress?: string; passedBasicChecks?: boolean }> {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is { tokenAddress?: string; passedBasicChecks?: boolean } =>
    typeof row === "object" && row !== null && !Array.isArray(row));
}

async function narrativeFunnel(latestScan: { id: string; startedAt: Date } | null) {
  if (!latestScan) {
    return { detected: 0, resolved: 0, dexMatched: 0, qualified: 0, enteredNarrativeLane: 0 };
  }
  const snapshots = await prisma.xNarrativeSnapshot.findMany({
    where: { scanId: latestScan.id, category: "token" },
    select: { narrativeKey: true, tokenAddresses: true, candidateDataJson: true }
  });
  const detected = new Set(snapshots.map((row) => row.narrativeKey));
  const resolved = new Set(snapshots.flatMap((row) => row.tokenAddresses.map((address) => address.toLowerCase())));
  const matched = new Set(snapshots.flatMap((row) => candidateRows(row.candidateDataJson)
    .map((candidate) => candidate.tokenAddress?.toLowerCase())
    .filter((address): address is string => Boolean(address))));
  const qualified = new Set(snapshots.flatMap((row) => candidateRows(row.candidateDataJson)
    .filter((candidate) => candidate.passedBasicChecks === true)
    .map((candidate) => candidate.tokenAddress?.toLowerCase())
    .filter((address): address is string => Boolean(address))));
  const resolvedAddresses = Array.from(resolved);
  const narrativeSources = Array.from(detected).map((key) => `x_narrative:${key}`);
  const enteredRows = resolvedAddresses.length && narrativeSources.length
    ? await prisma.$queryRaw<Array<{ tokenAddress: string }>>`
        SELECT DISTINCT token_address AS "tokenAddress"
        FROM candidate_discovery_sources
        WHERE source IN (${Prisma.join(narrativeSources)})
          AND lower(token_address) IN (${Prisma.join(resolvedAddresses)})
          AND last_discovered_at >= ${latestScan.startedAt}
      `
    : [];
  return {
    detected: detected.size,
    resolved: resolved.size,
    dexMatched: matched.size,
    qualified: qualified.size,
    enteredNarrativeLane: new Set(enteredRows.map((row) => row.tokenAddress.toLowerCase())).size,
    units: "distinct token narratives/contracts from the latest completed scan",
    stages: ["detected", "resolved", "dexMatched", "qualified", "enteredNarrativeLane"]
  };
}

export function deduplicateXPosts(posts: XPost[]) {
  const byId = new Map<string, XPost>();
  for (const post of posts) {
    if (!byId.has(post.id)) byId.set(post.id, post);
  }
  return Array.from(byId.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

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
  priceChange5m: number;
  freshnessBand: "PREFERRED" | "NORMAL" | "WATCH_ONLY" | "UNKNOWN";
  scamFlags: string[];
  passedBasicChecks: boolean;
};

export function associatedTokenAddresses(input: {
  category: string;
  confirmedAddresses: string[];
  symbol: string | null;
  exactAuthorCount: number;
  candidates: Array<{ tokenAddress: string }>;
  ambiguousSymbols: string[];
}) {
  if (input.category !== "token") return [];

  // Identity and qualification are intentionally separate. An exact contract
  // remains attributable even when its current DEX state fails market gates.
  // An unambiguous cashtag may resolve to one contract after two independent
  // authors, while ambiguous cashtags never persist a contract association.
  const symbolResolvedAddresses = input.symbol !== null &&
    input.exactAuthorCount >= 2 &&
    input.confirmedAddresses.length === 0 &&
    !input.ambiguousSymbols.includes(input.symbol)
      ? input.candidates.map((candidate) => candidate.tokenAddress)
      : [];

  const byNormalizedAddress = new Map<string, string>();
  for (const address of [...input.confirmedAddresses, ...symbolResolvedAddresses]) {
    if (!byNormalizedAddress.has(address.toLowerCase())) {
      byNormalizedAddress.set(address.toLowerCase(), address);
    }
  }
  return Array.from(byNormalizedAddress.values());
}

export function candidateFromPair(pair: NormalizedDexPair): Candidate {
  const ageMinutes = pair.pairCreatedAt ? Math.max(0, Math.floor((Date.now() - pair.pairCreatedAt.getTime()) / 60_000)) : null;
  const scamFlags: string[] = [];
  if ((pair.liquidityUsd ?? 0) < 10_000) scamFlags.push("liquidity_below_$10k");
  if ((pair.marketCap ?? pair.fdv ?? 0) < 75_000) scamFlags.push("market_cap_below_$75k");
  if (pair.sells5m > pair.buys5m * 2 && pair.sells5m >= 5) scamFlags.push("heavy_recent_selling");
  if (pair.priceChange5m <= -12) scamFlags.push("active_5m_price_collapse");
  if (pair.priceChange5m > 80) scamFlags.push("overextended_5m_price_spike");
  if (!pair.websiteUrl && !pair.twitterUrl && !pair.telegramUrl) scamFlags.push("no_project_links");
  if (ageMinutes !== null && ageMinutes < 15) scamFlags.push("pair_younger_than_15m");
  if (ageMinutes !== null && ageMinutes > 24 * 60) scamFlags.push("pair_older_than_24h_watch_only");
  const freshnessBand = ageMinutes === null ? "UNKNOWN" :
    ageMinutes >= 15 && ageMinutes <= 6 * 60 ? "PREFERRED" :
    ageMinutes <= 24 * 60 ? "NORMAL" : "WATCH_ONLY";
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
    priceChange5m: pair.priceChange5m,
    freshnessBand,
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
  const ambiguousSymbols: string[] = [];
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
    const byToken = new Map<string, NormalizedDexPair>();
    for (const pair of exact) {
      const key = pair.tokenAddress.toLowerCase();
      if (!byToken.has(key)) byToken.set(key, pair);
    }
    if (byToken.size === 1) {
      await persistIfQualified(Array.from(byToken.values())[0]);
    } else if (byToken.size > 1) {
      ambiguousSymbols.push(symbol);
      for (const pair of Array.from(byToken.values()).slice(0, 3)) {
        const candidate = candidateFromPair(pair);
        candidate.scamFlags = Array.from(new Set([...candidate.scamFlags, "ambiguous_cashtag"]));
        candidate.passedBasicChecks = false;
        candidates.push(candidate);
      }
    }
  }
  return { candidates: uniqueCandidates(candidates), ambiguousSymbols };
}

function scoreNarrative(input: {
  mentionCount: number;
  uniqueAuthorCount: number;
  engagementCount: number;
  recentPostCount: number | null;
  candidates: Candidate[];
  category: string;
  accelerationAdjustment: number;
  freshnessAdjustment: number;
}) {
  const bestCandidate = input.candidates.find((candidate) => candidate.passedBasicChecks);
  const authorDiversity = input.mentionCount ? input.uniqueAuthorCount / input.mentionCount : 0;
  const score = Math.round(Math.max(0, Math.min(100,
    Math.min(20, input.mentionCount * 4) +
    Math.min(25, input.uniqueAuthorCount * 6) +
    Math.min(15, Math.log10(input.engagementCount + 1) * 8) +
    Math.min(15, Math.log10((input.recentPostCount ?? 0) + 1) * 5) +
    (bestCandidate && input.category === "token" ? 20 : 0) +
    input.accelerationAdjustment +
    input.freshnessAdjustment -
    (authorDiversity < 0.5 && input.mentionCount >= 3 ? 15 : 0)
  )));
  const reasons = [
    `${input.mentionCount} sampled mentions from ${input.uniqueAuthorCount} unique authors.`,
    input.recentPostCount === null ? "No paid mention-count result was available." : `${input.recentPostCount} matching posts in X recent counts.`,
    bestCandidate ? `DEX Screener found a basic-check candidate: $${bestCandidate.symbol}.` : "No associated token passed basic DEX checks."
  ];
  return { score, reasons };
}

async function xEvidenceHealth() {
  const rows = await prisma.$queryRaw<Array<{
    exactCallsDetected: bigint; dexMatched: bigint; complete: bigint; partial: bigint;
    insufficient: bigint; reliableAnchors: bigint; measurementFailures: bigint;
    missing5m: bigint; missing15m: bigint; missing1h: bigint; missing6h: bigint; missing24h: bigint;
  }>>`
    SELECT
      (SELECT count(*) FROM x_narrative_posts WHERE cardinality(token_addresses) > 0) AS "exactCallsDetected",
      count(*) AS "dexMatched",
      count(*) FILTER (WHERE measurement_completeness_status = 'COMPLETE') AS complete,
      count(*) FILTER (WHERE measurement_completeness_status = 'PARTIAL') AS partial,
      count(*) FILTER (WHERE measurement_completeness_status = 'INSUFFICIENT_DATA') AS insufficient,
      count(*) FILTER (WHERE posting_anchor_distance_seconds <= 900) AS "reliableAnchors",
      count(*) FILTER (WHERE cardinality(measurement_failure_reasons) > 0) AS "measurementFailures",
      count(*) FILTER (WHERE return_5m_percent IS NULL) AS "missing5m",
      count(*) FILTER (WHERE return_15m_percent IS NULL) AS "missing15m",
      count(*) FILTER (WHERE return_1h_percent IS NULL) AS "missing1h",
      count(*) FILTER (WHERE return_6h_percent IS NULL) AS "missing6h",
      count(*) FILTER (WHERE return_24h_percent IS NULL) AS "missing24h"
    FROM x_profile_token_calls
  `;
  const row = rows[0];
  const value = (field: keyof typeof row) => Number(row?.[field] ?? 0);
  return {
    exactCallsDetected: value("exactCallsDetected"),
    dexMatched: value("dexMatched"),
    fullyMeasured: value("complete"),
    partiallyMeasured: value("partial"),
    insufficientData: value("insufficient"),
    reliablePostingAnchors: value("reliableAnchors"),
    measurementFailures: value("measurementFailures"),
    missingHorizons: {
      "5m": value("missing5m"), "15m": value("missing15m"), "1h": value("missing1h"),
      "6h": value("missing6h"), "24h": value("missing24h")
    },
    timingAnchorMaximumMinutes: 15,
    evidenceOnly: true
  };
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

    const completedScanCount = await prisma.xNarrativeScan.count({ where: { status: "COMPLETED" } });
    await xCuratedIdentityService.resolveDue().catch((error) => {
      logger.warn("[X_CURATED_IDENTITY_RESOLUTION_FAILED]", {
        error: error instanceof Error ? error.message : "Unknown curated identity resolution failure"
      });
    });
    const discoveryQueries = xDiscoveryQueriesForScan(completedScanCount);
    await xAccountWatchlistService.reclassify();
    const monitoredAccounts = await xAccountWatchlistService.monitoredUsernames(12, completedScanCount);
    const broadQuery = augmentWithWatchlistAuthors(
      discoveryQueries.broad,
      monitoredAccounts.map((account) => account.username)
    );
    const finalists = await dexFinalistsForX();
    const finalistQuery = buildDexFinalistQuery(finalists);
    const exactQuery = finalistQuery ?? discoveryQueries.exact;
    const queryFamily = `B${completedScanCount % X_BROAD_DISCOVERY_QUERIES.length}:E${finalistQuery ? "DEX_FINALISTS" : completedScanCount % X_EXACT_DISCOVERY_QUERIES.length}`;
    const recordedQuery = `FAMILY:${queryFamily} | BROAD: ${broadQuery} | EXACT: ${exactQuery} | WATCHLIST:${monitoredAccounts.length}`;
    const scan = await prisma.xNarrativeScan.create({ data: { query: recordedQuery } });
    try {
      const usageBeforeScan = await xUsageBudgetService.status();
      const [broadResponse, exactResponse] = await Promise.all([
        xApiClient.searchRecent(broadQuery, 10),
        xApiClient.searchRecent(exactQuery, 10)
      ]);
      const posts = deduplicateXPosts([
        ...(broadResponse.data ?? []),
        ...(exactResponse.data ?? [])
      ]);
      const includedUsers = [
        ...(broadResponse.includes?.users ?? []),
        ...(exactResponse.includes?.users ?? [])
      ];
      const includedReferencedPosts = [
        ...(broadResponse.includes?.tweets ?? []),
        ...(exactResponse.includes?.tweets ?? [])
      ];
      await xAccountWatchlistService.recordAuthorIdentities(includedUsers);
      await xAccountWatchlistService.reclassify();
      const { extracted, narratives } = groupNarratives(posts);

      for (const row of extracted) {
        const metrics = row.post.public_metrics ?? {};
        const relationships = extractXPostRelationships({
          post: row.post,
          referencedPosts: includedReferencedPosts,
          users: includedUsers
        });
        const safeLinks = analyzePostLinks(row.post.text);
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
            ...relationships,
            ...safeLinks,
            cashtags: row.cashtags,
            hashtags: row.hashtags,
            tokenAddresses: row.tokenAddresses,
            narrativeLabels: row.narratives.map((item) => item.displayName)
          },
          update: {
            text: row.post.text,
            postCreatedAt: new Date(row.post.created_at),
            likeCount: metrics.like_count ?? 0,
            replyCount: metrics.reply_count ?? 0,
            repostCount: metrics.retweet_count ?? 0,
            quoteCount: metrics.quote_count ?? 0,
            ...relationships,
            ...safeLinks,
            cashtags: row.cashtags,
            hashtags: row.hashtags,
            tokenAddresses: row.tokenAddresses,
            narrativeLabels: row.narratives.map((item) => item.displayName)
          }
        });
      }

      const topNarratives = narratives.slice(0, 12);
      const previousRows = await prisma.xNarrativeSnapshot.findMany({
        where: {
          narrativeKey: { in: topNarratives.map((narrative) => narrative.key) },
          scan: { query: { startsWith: `FAMILY:${queryFamily} |` }, status: "COMPLETED" }
        },
        orderBy: { createdAt: "desc" }
      });
      const previousByKey = new Map<string, (typeof previousRows)[number]>();
      for (const row of previousRows) {
        if (!previousByKey.has(row.narrativeKey)) previousByKey.set(row.narrativeKey, row);
      }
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
        const evidence = exactTokenEvidence(narrative);
        const canAssociateSymbol = evidence.symbol !== null && evidence.exactAuthorCount >= 2;
        const resolution = evidence.symbol || evidence.confirmedAddresses.length
          ? await resolveCandidates(
              canAssociateSymbol && evidence.symbol && evidence.confirmedAddresses.length === 0 ? [evidence.symbol] : [],
              evidence.confirmedAddresses
            )
          : { candidates: [], ambiguousSymbols: [] };
        const candidates = resolution.candidates;
        candidateCount += candidates.length;
        const recentPostCount = countResults.get(narrative.key) ?? null;
        const previous = previousByKey.get(narrative.key);
        const mentionRatio = previous?.mentionCount
          ? narrative.mentionCount / previous.mentionCount
          : null;
        const engagementRatio = previous?.engagementCount
          ? narrative.engagementCount / previous.engagementCount
          : null;
        const authorDelta = previous
          ? narrative.uniqueAuthorCount - previous.uniqueAuthorCount
          : null;
        const accelerationAdjustment =
          mentionRatio !== null && mentionRatio >= 1.5 && (authorDelta ?? 0) > 0 ? 8 :
          mentionRatio !== null && mentionRatio <= 0.6 ? -6 :
          0;
        const freshness = narrativeFreshness(narrative.posts);
        const scored = scoreNarrative({
          ...narrative,
          recentPostCount,
          candidates,
          accelerationAdjustment,
          freshnessAdjustment: freshness.scoreAdjustment
        });
        scored.reasons.push(previous
          ? `Acceleration: mentions ${mentionRatio?.toFixed(2) ?? "n/a"}x, unique authors ${authorDelta! >= 0 ? "+" : ""}${authorDelta}, engagement ${engagementRatio?.toFixed(2) ?? "n/a"}x versus the prior scan.`
          : "Acceleration baseline will be available after the next comparable scan.");
        scored.reasons.push(
          `Freshness: ${freshness.within3h}/${narrative.mentionCount} mentions within 3h, ${freshness.within6h}/${narrative.mentionCount} within 6h; weighted evidence ${freshness.weightedMentions.toFixed(2)}.`
        );
        if (narrative.category !== "token") {
          scored.reasons.push("Broad-theme momentum is context only and cannot confirm a token contract.");
        }
        const coordinationFlags = detectCoordinatedPromotion(narrative.posts);
        if (coordinationFlags.length) {
          await prisma.xNarrativePost.updateMany({
            where: { postId: { in: narrative.posts.map((row) => row.post.id) } },
            data: { coordinationFlags }
          });
        }
        const scamFlags = Array.from(new Set([
          ...(narrative.uniqueAuthorCount < 2 && narrative.mentionCount >= 2 ? ["low_author_diversity"] : []),
          ...(narrative.category === "token" && evidence.exactAuthorCount < 2 ? ["insufficient_exact_author_confirmation"] : []),
          ...resolution.ambiguousSymbols.map(() => "ambiguous_cashtag"),
          ...coordinationFlags,
          ...candidates.flatMap((candidate) => candidate.scamFlags)
        ]));
        const associatedAddresses = associatedTokenAddresses({
          category: narrative.category,
          confirmedAddresses: evidence.confirmedAddresses,
          symbol: evidence.symbol,
          exactAuthorCount: evidence.exactAuthorCount,
          candidates,
          ambiguousSymbols: resolution.ambiguousSymbols
        });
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
            cashtags: evidence.symbol ? [evidence.symbol] : narrative.cashtags,
            tokenAddresses: associatedAddresses,
            candidateDataJson: candidates as unknown as Prisma.InputJsonValue,
            reasons: scored.reasons,
            scamFlags
          }
        });

        const associatedAddressSet = new Set(associatedAddresses.map((address) => address.toLowerCase()));
        for (const row of narrative.posts) {
          // Measure every uniquely resolved exact-token call, including calls
          // whose token fails preliminary trading filters. Excluding failed
          // tokens would hide rugs and create survivorship bias in author
          // reputation. These records remain evidence-only and never bypass
          // the normal candidate or trading gates.
          const matchingCandidates = candidates.filter((candidate) => associatedAddressSet.has(candidate.tokenAddress.toLowerCase()) && (
            narrative.category === "token" &&
            (row.tokenAddresses.some((address) => address.toLowerCase() === candidate.tokenAddress.toLowerCase()) ||
             row.cashtags.some((symbol) => symbol.toLowerCase() === evidence.symbol?.toLowerCase()))
          ));
          const persistedPost = matchingCandidates.length > 0
            ? await prisma.xNarrativePost.findUnique({
                where: { postId: row.post.id },
                select: { postType: true, coordinationFlags: true }
              })
            : null;
          for (const candidate of matchingCandidates) {
            const discoveredAt = new Date();
            const mentionedAt = new Date(row.post.created_at);
            const call = await prisma.xProfileTokenCall.upsert({
              where: { postId_tokenAddress: { postId: row.post.id, tokenAddress: candidate.tokenAddress } },
              create: {
                postId: row.post.id,
                authorId: row.post.author_id,
                tokenAddress: candidate.tokenAddress,
                tokenSymbol: candidate.symbol,
                mentionedAt,
                observedAt: discoveredAt,
                entryPriceUsd: candidate.priceUsd,
                entryLiquidityUsd: candidate.liquidityUsd,
                postingPriceUsd: candidate.priceUsd,
                postingLiquidityUsd: candidate.liquidityUsd,
                postingMarketObservedAt: discoveredAt,
                postingAnchorDistanceSeconds: Math.max(0, Math.round((discoveredAt.getTime() - mentionedAt.getTime()) / 1_000))
              },
              update: {}
            });
            if (candidate.priceUsd && candidate.priceUsd > 0) {
              await prisma.xProfilePriceObservation.upsert({
                where: { id: call.id },
                create: {
                  id: call.id,
                  callId: call.id,
                  observedAt: discoveredAt,
                  priceUsd: candidate.priceUsd,
                  liquidityUsd: candidate.liquidityUsd,
                  source: "DEXSCREENER_EXACT_CALL_DISCOVERY"
                },
                update: {}
              });
            }
            const hasExactAddress = row.tokenAddresses.some(
              (address) => address.toLowerCase() === candidate.tokenAddress.toLowerCase()
            );
            await xEvidenceExperimentService.register({
              callId: call.id,
              postId: row.post.id,
              authorId: row.post.author_id,
              tokenAddress: candidate.tokenAddress,
              tokenSymbol: candidate.symbol,
              associationType: hasExactAddress ? "EXACT_ADDRESS" : "UNAMBIGUOUS_CASHTAG",
              postType: persistedPost?.postType ?? "ORIGINAL",
              mentionedAt,
              detectedAt: discoveredAt,
              coordinated: Boolean(persistedPost?.coordinationFlags.length)
            }).catch((error) => logger.warn("[X_EVIDENCE_EXPERIMENT_REGISTER_FAILED]", {
              postId: row.post.id,
              tokenAddress: candidate.tokenAddress,
              error: error instanceof Error ? error.message : "Unknown experiment persistence error"
            }));
          }
        }
      }

      const exactMintAddresses = Array.from(new Set(extracted.flatMap((row) => row.tokenAddresses)));
      const convergence = await xIndependentConvergenceService.recordForExactMints(exactMintAddresses)
        .catch((error) => {
          logger.warn("[X_CONVERGENCE_RECORD_FAILED]", {
            error: error instanceof Error ? error.message : "Unknown convergence persistence error"
          });
          return { evaluatedExactMints: exactMintAddresses.length, recorded: 0 };
        });

      const usage = await xUsageBudgetService.recordScan();
      const estimatedScanCostUsd = Math.max(
        0,
        Number(usage.estimatedCostUsd.toString()) - usageBeforeScan.estimatedCostUsd
      );
      const finished = await prisma.xNarrativeScan.update({
        where: { id: scan.id },
        data: {
          status: "COMPLETED",
          postCount: posts.length,
          narrativeCount: topNarratives.length,
          candidateCount,
          estimatedCostUsd: estimatedScanCostUsd,
          finishedAt: new Date(),
          notes: `Narrative, account-watchlist and independent-convergence evidence are shadow-only; none directly authorize trades. DEX candidates still require normal risk checks. Watchlist accounts monitored: ${monitoredAccounts.length}. Exact-mint convergence recorded: ${convergence.recorded}/${convergence.evaluatedExactMints}. Exact lane: ${finalistQuery ? `${finalists.length} batched DEX finalists` : "rotating generic discovery"}. Query family: ${queryFamily}.`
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
    const [usage, recentScans, latestSuccessfulScan, narrativeCount, profileCount, candidatePolicy, watchlist, convergenceCount, curatedIdentity, evidenceHealth, exactAccountMonitoring] = await Promise.all([
      xUsageBudgetService.status(),
      prisma.xNarrativeScan.findMany({ orderBy: { startedAt: "desc" }, take: 20 }),
      prisma.xNarrativeScan.findFirst({ where: { status: "COMPLETED" }, orderBy: { startedAt: "desc" } }),
      prisma.xNarrativeSnapshot.count(),
      prisma.xProfileReputation.count({ where: { measuredCallCount: { gt: 0 } } }),
      narrativeCandidatePolicyService.get().catch(() => null),
      xAccountWatchlistService.counts(),
      prisma.xTokenConvergenceObservation.count(),
      xCuratedIdentityService.status(),
      xEvidenceHealth(),
      xExactAccountScannerService.status()
    ]);
    const funnel = await narrativeFunnel(latestSuccessfulScan);
    const intervalMs = Math.max(1, env.xNarrativeScanIntervalHours) * 3_600_000;
    const nextScanDue = latestSuccessfulScan
      ? new Date(latestSuccessfulScan.startedAt.getTime() + intervalMs)
      : new Date();
    const consecutiveFailures = recentScans.findIndex((scan) => scan.status === "COMPLETED");
    const normalizedFailureCount = consecutiveFailures === -1 ? recentScans.length : consecutiveFailures;
    return {
      configured: xApiClient.isConfigured(),
      enabled: xApiClient.isEnabled(),
      scanIntervalHours: env.xNarrativeScanIntervalHours,
      postsPerScan: env.xNarrativePostsPerScan,
      countsPerScan: env.xNarrativeCountsPerScan,
      usage,
      latestScan: recentScans[0] ?? null,
      workerHealth: {
        status: normalizedFailureCount > 0 || Date.now() > nextScanDue.getTime() + 30 * 60_000 ? "DEGRADED" : "HEALTHY",
        lastSuccessfulScanAt: latestSuccessfulScan?.finishedAt ?? null,
        nextScanDueAt: nextScanDue,
        consecutiveFailures: normalizedFailureCount,
        actualPostsReturned: latestSuccessfulScan?.postCount ?? 0,
        lastSuccessfulQuery: latestSuccessfulScan?.query ?? null
      },
      narrativeCount,
      measuredProfileCount: profileCount,
      watchlist: {
        groups: watchlist,
        identityResolution: curatedIdentity,
        evidenceOnly: true,
        directlyAuthorizesTrades: false
      },
      exactAccountMonitoring,
      convergence: {
        exactMintObservationCount: convergenceCount,
        evidenceMode: "SHADOW_ONLY",
        directlyAuthorizesTrades: false,
        windows: "up to 60 minutes; quotes and replies excluded from independent-author counts"
      },
      funnel,
      evidenceHealth,
      candidatePolicy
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
