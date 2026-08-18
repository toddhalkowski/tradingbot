import { env } from "../config/env.js";
import { dexScreenerClient } from "../integrations/dexScreener/dexScreenerClient.js";
import { dexScreenerWebSocket } from "../integrations/dexScreener/dexScreenerWebSocket.js";
import type { NormalizedDexPair } from "../integrations/dexScreener/dexScreenerTypes.js";
import { pairRepository } from "../db/repositories/pairRepository.js";
import { tokenRepository } from "../db/repositories/tokenRepository.js";
import { logger } from "../utils/logger.js";
import { candidatePoolService } from "../services/candidatePoolService.js";
import { prisma } from "../db/client.js";
import type { DexDiscoveryEvent } from "../integrations/dexScreener/dexScreenerTypes.js";
import { narrativeCandidatePolicyService } from "../services/narrativeCandidatePolicyService.js";
import { candidateDiscoveryHealthService } from "../services/candidateDiscoveryHealthService.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";

let started = false;
let running = false;
let activePassId: number | null = null;
let passSequence = 0;
let staleMonitorStarted = false;
let queryRotation = 0;
const DISCOVERY_ENRICHMENT_LIMIT = 40;
// Recovery queries currently produce roughly 100-120 unique events. This cap
// lets a depleted pool exhaust that source set in controlled 20-token batches
// without turning discovery into an unbounded scan.
const RECOVERY_ENRICHMENT_LIMIT = 150;
const ACTIVE_POOL_FLOOR = 75;
const FRESH_POOL_TARGET = 40;
const EFFECTIVE_QUALIFIED_FLOOR = 40;
const ENRICHMENT_BATCH_SIZE = 20;
const MAX_CANDIDATES_PER_NARRATIVE = 5;
const RECENT_EVALUATION_EXCLUSION_MINUTES = 10;
const BREAKOUT_MONITOR_MINIMUM_EVALUATIONS = 250;
const BREAKOUT_MONITOR_FAILURE_RATE = 0.95;
let lastBreakoutMonitorAlertAt = 0;

const rotatingQueries = [
  ["solana meme", "pump fun", "solana new"],
  ["solana memecoin", "solana community", "pumpfun launch"],
  ["solana viral", "solana new pair", "solana trending"],
  ["pumpfun meme", "solana trending", "solana launch"]
];
const recoveryQueries = [
  "pumpfun new launch",
  "pump.fun launch",
  "solana token launch",
  "solana new pair",
  "moonshot solana",
  "believe app solana"
];
// V8 shares the existing controlled DEX request budget. These searches reserve
// discovery attention for early Pump.fun/PumpSwap launches; market-cap and
// liquidity eligibility are still verified only after DEX enrichment.
const v8EarlyLaunchQueries = [
  "pumpswap new",
  "pump.fun graduating",
  "pumpfun bonding curve",
  "pumpswap solana meme"
];
type SourcePerformance = {
  observed: number;
  uniqueObserved: number;
  fresh: number;
  qualified: number;
  uniqueQualified: number;
  cooldownUntil: Date | null;
};

type DiscoveryLane = "proven" | "launch" | "narrative" | "experimental";

const sourcePerformance = new Map<string, SourcePerformance>();

function ageMinutes(pair: NormalizedDexPair) {
  if (!pair.pairCreatedAt) return null;
  return Math.max(0, (Date.now() - pair.pairCreatedAt.getTime()) / 60_000);
}

function activityRank(pair: NormalizedDexPair, firstDiscoveredAt?: Date | null) {
  const txns5m = pair.buys5m + pair.sells5m;
  const age = ageMinutes(pair) ?? 1_440;
  return (
    Math.min(pair.volume5m / Math.max(env.minVolume5mUsd, 1), 8) * 4 +
    Math.min(txns5m / Math.max(env.min5mTxns, 1), 5) * 3 +
    Math.min((pair.liquidityUsd ?? 0) / Math.max(env.minLiquidityUsd, 1), 5) * 2 +
    Math.max(0, 1 - age / (24 * 60)) * 2 +
    (firstDiscoveredAt && Date.now() - firstDiscoveredAt.getTime() <= 6 * 3_600_000 ? 4 : 0)
  );
}

function isQualifiedCandidate(pair: NormalizedDexPair) {
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  const liquidity = pair.liquidityUsd ?? 0;
  const txns5m = pair.buys5m + pair.sells5m;
  return marketCap >= env.minMarketCapUsd &&
    marketCap <= env.maxBuyMarketCapUsd &&
    liquidity >= env.minLiquidityUsd &&
    pair.volume5m >= env.minVolume5mUsd &&
    pair.volume5m >= liquidity * env.minVolume5mLiquidityRatio &&
    txns5m >= env.min5mTxns;
}

// Discovery is intentionally looser than V5 execution: a prospect may enter
// the pool while volume is building, but it still needs four snapshots and must
// pass every V5 entry gate before a paper order can exist.
export function isV5DiscoveryProspect(pair: NormalizedDexPair) {
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  const liquidity = pair.liquidityUsd ?? 0;
  const transactions = pair.buys5m + pair.sells5m;
  const age = ageMinutes(pair);
  return age !== null &&
    age >= env.minPairAgeMinutes && age <= env.maxPairAgeHours * 60 &&
    marketCap >= env.minMarketCapUsd && marketCap <= env.maxBuyMarketCapUsd &&
    liquidity >= env.minLiquidityUsd &&
    pair.volume5m >= env.minVolume5mUsd * 0.5 &&
    transactions >= Math.max(5, Math.floor(env.min5mTxns / 2)) &&
    pair.priceChange5m > -12 && pair.priceChange5m <= 80;
}

export function isV8DiscoveryProspect(pair: NormalizedDexPair) {
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  const liquidity = pair.liquidityUsd ?? 0;
  const transactions = pair.buys5m + pair.sells5m;
  const age = ageMinutes(pair);
  return age !== null && age >= 15 && age <= 12 * 60 &&
    marketCap >= 40_000 && marketCap <= 100_000 &&
    liquidity >= marketCap * 0.10 &&
    pair.volume5m >= env.minVolume5mUsd * 0.5 &&
    transactions >= Math.max(5, Math.floor(env.min5mTxns / 2)) &&
    pair.priceChange5m > -12 && pair.priceChange5m <= 80;
}

// Discovery-only runway for coins approaching V8's executable $40k floor.
// This does not alter isV8DiscoveryProspect or any V8 trading gate.
export function isV8WarmupProspect(pair: NormalizedDexPair) {
  const marketCap = pair.marketCap ?? pair.fdv ?? 0;
  const liquidity = pair.liquidityUsd ?? 0;
  const transactions = pair.buys5m + pair.sells5m;
  const age = ageMinutes(pair);
  return age !== null && age >= 5 && age <= 12 * 60 &&
    marketCap >= 10_000 && marketCap <= 100_000 &&
    liquidity >= Math.max(3_000, marketCap * 0.08) &&
    pair.volume5m >= Math.max(500, env.minVolume5mUsd * 0.5) &&
    transactions >= Math.max(8, Math.floor(env.min5mTxns * 0.8)) &&
    pair.priceChange5m > -12 && pair.priceChange5m <= 80;
}

function v8EarlyLaunchPriority(pair: NormalizedDexPair) {
  if (!isV8DiscoveryProspect(pair)) return 0;
  const age = ageMinutes(pair) ?? Number.POSITIVE_INFINITY;
  const dex = `${pair.dexId ?? ""}`.toLowerCase();
  const pumpSource = dex.includes("pump") ? 4 : 0;
  const ageScore = age <= 180 ? 4 : age <= 360 ? 2 : 1;
  const relativeActivity = (pair.liquidityUsd ?? 0) > 0
    ? Math.min(3, pair.volume5m / (pair.liquidityUsd ?? 1)) : 0;
  return pumpSource + ageScore + relativeActivity;
}

async function persistFreshCandidate(pair: NormalizedDexPair, event?: DexDiscoveryEvent) {
  const token = await tokenRepository.upsertToken(pair);
  await pairRepository.upsertPair(pair, token.id);
  const sourceLane = event ? discoveryLane(event) : "experimental";
  const lane = sourceLane === "narrative"
    ? "X_EXACT_SHADOW"
    : isV8WarmupProspect(pair) && !isQualifiedCandidate(pair) ? "V8_LOW_CAP_WARMUP"
      : isV5DiscoveryProspect(pair) ? "V5_WARMUP" : "REGULAR";
  const admission = await candidatePoolService.admit({
    tokenAddress: pair.tokenAddress,
    lane,
    source: event?.sources[0] ?? "DEX_DISCOVERY",
    metadata: { discoverySources: event?.sources ?? [], sourceLane, shadowOnly: lane !== "REGULAR" }
  });
  if (!admission.admitted && lane === "V5_WARMUP") {
    await candidatePoolService.admit({
      tokenAddress: pair.tokenAddress, lane: "REGULAR",
      source: event?.sources[0] ?? "DEX_DISCOVERY",
      metadata: { discoverySources: event?.sources ?? [], sourceLane, v5WarmupOverflow: true }
    });
  }
}

async function activeNarrativeDiscovery(): Promise<{
  queries: string[];
  events: DexDiscoveryEvent[];
} & Awaited<ReturnType<typeof narrativeCandidatePolicyService.get>>> {
  const policy = await narrativeCandidatePolicyService.get();
  const rows = await prisma.xNarrativeSnapshot.findMany({
    where: {
      createdAt: { gte: new Date(Date.now() - 12 * 3_600_000) },
      score: { gte: 50 },
      uniqueAuthorCount: { gte: 2 },
      scamFlags: { isEmpty: true }
    },
    orderBy: [{ createdAt: "desc" }, { score: "desc" }],
    take: 80,
    select: {
      id: true,
      narrativeKey: true,
      displayName: true,
      category: true,
      mentionCount: true,
      uniqueAuthorCount: true,
      engagementCount: true,
      score: true,
      cashtags: true,
      tokenAddresses: true,
      createdAt: true,
      scan: { select: { query: true } }
    }
  });
  const latestByKey = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    if (!latestByKey.has(row.narrativeKey)) latestByKey.set(row.narrativeKey, row);
  }
  const queryFamily = (query: string) => query.match(/^FAMILY:([^|]+)\s*\|/)?.[1]?.trim() ?? null;
  const rankedRows = Array.from(latestByKey.values())
    .map((row) => {
      const family = queryFamily(row.scan.query);
      const previous = family === null ? undefined : rows.find((candidate) =>
        candidate.narrativeKey === row.narrativeKey &&
        candidate.id !== row.id &&
        queryFamily(candidate.scan.query) === family);
      const mentionAcceleration = previous?.mentionCount
        ? row.mentionCount / previous.mentionCount
        : 1;
      const authorAcceleration = previous
        ? row.uniqueAuthorCount - previous.uniqueAuthorCount
        : 0;
      const engagementAcceleration = previous?.engagementCount
        ? row.engagementCount / previous.engagementCount
        : 1;
      const accelerationScore =
        Math.min(3, mentionAcceleration) * 5 +
        Math.max(-3, Math.min(3, authorAcceleration)) * 3 +
        Math.min(3, engagementAcceleration) * 2;
      return { row, accelerationScore };
    })
    .sort((a, b) => b.accelerationScore - a.accelerationScore || b.row.score - a.row.score);
  const exactCashtags = rankedRows
    .map(({ row }) => row)
    .filter((row) => row.category === "token")
    .flatMap((row) => row.cashtags.map((symbol) => `$${symbol}`));
  // Themes may help DEX discovery, but only exact token narratives receive a
  // reserved candidate slot. Normal market/risk checks still apply afterward.
  const narrativeTerms = rankedRows
    .map(({ row }) => row)
    .filter((row) => row.category !== "token")
    .map((row) => row.displayName);
  const seen = new Set<string>();
  const events: DexDiscoveryEvent[] = [];
  const perNarrative = new Map<string, number>();
  for (const { row } of rankedRows.filter(({ row: candidate }) => candidate.category === "token")) {
    for (const tokenAddress of row.tokenAddresses) {
      const normalized = tokenAddress.toLowerCase();
      const narrativeCount = perNarrative.get(row.narrativeKey) ?? 0;
      if (
        seen.has(normalized) ||
        narrativeCount >= MAX_CANDIDATES_PER_NARRATIVE ||
        events.length >= policy.limit
      ) continue;
      seen.add(normalized);
      perNarrative.set(row.narrativeKey, narrativeCount + 1);
      const source = `x_narrative:${row.narrativeKey}`;
      events.push({
        chainId: env.alertChainId,
        tokenAddress,
        source,
        sources: [source],
        receivedAt: row.createdAt.getTime()
      });
    }
  }
  return {
    queries: Array.from(new Set([...exactCashtags, ...narrativeTerms])).slice(0, 2),
    events,
    ...policy
  };
}

export function sourcePriorityForStats(stats: SourcePerformance | undefined) {
  if (!stats || stats.observed < 5) return 0.5;
  const qualifiedObservationYield = Math.min(1, stats.qualified / Math.max(stats.observed, 1));
  const freshObservationYield = Math.min(1, stats.fresh / Math.max(stats.observed, 1));
  const uniqueQualifiedYield = Math.min(1, stats.uniqueQualified / Math.max(stats.uniqueObserved, 1));
  return qualifiedObservationYield * 0.35 + uniqueQualifiedYield * 0.45 + freshObservationYield * 0.2;
}

function sourcePriority(sources: string[]) {
  return Math.max(...sources.map((source) => {
    return sourcePriorityForStats(sourcePerformance.get(source));
  }), 0.1);
}

function sourceCoolingDown(source: string) {
  const cooldownUntil = sourcePerformance.get(source)?.cooldownUntil;
  return Boolean(cooldownUntil && cooldownUntil.getTime() > Date.now());
}

export function historicallyRepetitiveAndUnproductive(stats: SourcePerformance | undefined) {
  if (!stats || stats.uniqueObserved < 4) return false;
  const observationsPerUniqueToken = stats.observed / Math.max(stats.uniqueObserved, 1);
  const uniqueQualifiedYield = stats.uniqueQualified / Math.max(stats.uniqueObserved, 1);
  const qualifiedObservationYield = stats.qualified / Math.max(stats.observed, 1);
  return observationsPerUniqueToken >= 10 &&
    uniqueQualifiedYield < 0.02 &&
    qualifiedObservationYield < 0.02;
}

export function sourceCooldownEligible(stats: SourcePerformance | undefined) {
  if (!stats || stats.uniqueObserved < 20) return true;
  // Novelty and quality are separate. A productive feed may legitimately
  // refresh known candidates and must not be silenced merely because the same
  // addresses remain active. Only feeds with weak historical qualification
  // yield are eligible for repetition cooldowns.
  return stats.uniqueQualified / Math.max(stats.uniqueObserved, 1) < 0.05;
}

export function prioritizeRecoveryEvents(
  events: DexDiscoveryEvent[],
  existingAddresses: ReadonlySet<string>
) {
  return [...events].sort((a, b) => {
    const aExisting = existingAddresses.has(a.tokenAddress.toLowerCase());
    const bExisting = existingAddresses.has(b.tokenAddress.toLowerCase());
    // Within recovery, unseen addresses receive the first opportunity in each
    // source lane. Source quality remains the second ordering criterion, so a
    // rotating experimental lane cannot crowd out productive proven feeds.
    return Number(aExisting) - Number(bExisting) ||
      recoverySourcePriority(b.sources, bExisting) - recoverySourcePriority(a.sources, aExisting);
  });
}

function discoveryLane(event: DexDiscoveryEvent): DiscoveryLane {
  if (event.sources.some((source) => source.startsWith("x_narrative:"))) return "narrative";
  if (event.sources.some((source) =>
    source === "boosted_top" || source === "boosted_latest" || source === "profile_latest"
  )) return "proven";
  if (event.sources.some((source) => /pump|launch|new pair|moonshot|believe/i.test(source))) return "launch";
  return "experimental";
}

function isV8DiscoverySource(event: DexDiscoveryEvent) {
  return event.sources.some((source) =>
    v8EarlyLaunchQueries.some((query) => source.toLowerCase().includes(query.toLowerCase()))
  );
}

export function selectByLane(events: DexDiscoveryEvent[], limit: number, narrativeLimit: number) {
  const targetSize = Math.min(limit, events.length);
  const laneLimits: Record<DiscoveryLane, number> = {
    proven: Math.floor(targetSize * 0.75),
    launch: Math.floor(targetSize * 0.1),
    narrative: Math.min(narrativeLimit, Math.floor(targetSize * 0.1)),
    experimental: 0
  };
  laneLimits.experimental = Math.max(0, targetSize - laneLimits.proven - laneLimits.launch - laneLimits.narrative);
  const lanes = new Map<DiscoveryLane, DexDiscoveryEvent[]>([
    ["proven", []], ["launch", []], ["narrative", []], ["experimental", []]
  ]);
  for (const event of events) lanes.get(discoveryLane(event))?.push(event);
  const selected: DexDiscoveryEvent[] = [];
  const selectedAddresses = new Set<string>();
  const add = (event: DexDiscoveryEvent) => {
    const key = event.tokenAddress.toLowerCase();
    if (selectedAddresses.has(key)) return;
    selected.push(event);
    selectedAddresses.add(key);
  };
  for (const lane of ["proven", "launch", "narrative", "experimental"] as DiscoveryLane[]) {
    lanes.get(lane)?.slice(0, laneLimits[lane]).forEach(add);
  }
  // Unused launch/narrative capacity is filled only from proven or rotating
  // experimental discovery. This preserves their exposure ceilings.
  for (const event of [...(lanes.get("proven") ?? []), ...(lanes.get("experimental") ?? [])]) {
    if (selected.length >= targetSize) break;
    add(event);
  }
  // When proven/experimental supply is scarce, an absolute quota derived from
  // the theoretical batch can still make launch results exceed 15% of the
  // actual batch. Recalculate the ceiling from the selected non-launch base.
  const selectedNonLaunch = selected.filter((event) => discoveryLane(event) !== "launch");
  const selectedLaunch = selected.filter((event) => discoveryLane(event) === "launch");
  const launchLimitForActualBatch = Math.min(
    laneLimits.launch,
    Math.floor(selectedNonLaunch.length * 0.10 / 0.90 + 1e-9)
  );
  const correctedSelection = [
    ...selectedNonLaunch,
    ...selectedLaunch.slice(0, launchLimitForActualBatch)
  ].slice(0, targetSize);
  return {
    selected: correctedSelection,
    laneLimits: { ...laneLimits, launch: launchLimitForActualBatch }
  };
}

function recoverySourcePriority(sources: string[], existing: boolean) {
  const proven = sources.includes("boosted_top") ? 7
    : sources.includes("boosted_latest") ? 5
      : sources.includes("profile_latest") ? 3 : 0;
  const launchExploration = sources.some((source) =>
    /pump|launch|new pair|moonshot|believe/i.test(source)
  ) ? 1 : 0;
  const repeatedlyUnproductive = existing && sources.every((source) => {
    const stats = sourcePerformance.get(source);
    return Boolean(stats && stats.observed >= 5 && stats.uniqueQualified === 0);
  }) ? 4 : 0;
  const v8EarlyLaunch = sources.some((source) =>
    v8EarlyLaunchQueries.some((query) => source.toLowerCase().includes(query.toLowerCase()))
  ) ? 2 : 0;
  return proven + launchExploration + v8EarlyLaunch + sourcePriority(sources) - repeatedlyUnproductive;
}

export function excludeRecentlyEvaluatedEvents(
  events: DexDiscoveryEvent[],
  recentlyEvaluatedAddresses: ReadonlySet<string>
) {
  return events.filter((event) => !recentlyEvaluatedAddresses.has(event.tokenAddress.toLowerCase()));
}

async function persistentBreakoutMonitor() {
  const rows = await prisma.$queryRaw<Array<{ evaluated: number; failed: number }>>`
    SELECT count(*)::int AS evaluated,
      count(*) FILTER (WHERE evaluation_json->'checks'->>'persistentBreakout'='false')::int AS failed
    FROM v5_paper_decisions
    WHERE decision_schema_version='v5-learning-complete-liquidity-control-v7'
      AND created_at>=now()-interval '24 hours'
  `;
  const evaluated = rows[0]?.evaluated ?? 0;
  const failed = rows[0]?.failed ?? 0;
  const failureRate = evaluated ? failed / evaluated : 0;
  const alert = evaluated >= BREAKOUT_MONITOR_MINIMUM_EVALUATIONS &&
    failureRate >= BREAKOUT_MONITOR_FAILURE_RATE;
  if (alert && Date.now() - lastBreakoutMonitorAlertAt >= 30 * 60_000) {
    lastBreakoutMonitorAlertAt = Date.now();
    logger.warn("[V7_PERSISTENT_BREAKOUT_GATE_AUDIT_DUE]", {
      evaluated, failed, failureRate,
      note: "Audit measurement parity; do not loosen the entry threshold automatically."
    });
  }
  return { evaluated, failed, failureRate, alert };
}

function chunks<T>(rows: T[], size: number) {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) =>
    rows.slice(index * size, (index + 1) * size)
  );
}

function assertPassActive(passId: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (activePassId !== passId) throw new Error("Discovery pass was superseded after timeout");
}

async function runDiscoveryPass() {
  if (running) return;
  running = true;
  const passId = ++passSequence;
  activePassId = passId;
  const controller = new AbortController();
  let timedOut = false;
  const startedAt = Date.now();
  const timeout = setTimeout(() => {
    if (activePassId !== passId) return;
    timedOut = true;
    controller.abort(new Error(`DEX discovery pass exceeded ${env.dexDiscoveryPassTimeoutMs}ms`));
    activePassId = null;
    running = false;
    logger.error("[DEX_DISCOVERY_PASS_TIMEOUT]", { passId, timeoutMs: env.dexDiscoveryPassTimeoutMs });
    void runtimeSafetyService.heartbeat("token-discovery", "ERROR", {
      passId,
      reason: "PASS_TIMEOUT",
      timeoutMs: env.dexDiscoveryPassTimeoutMs
    }).catch(() => undefined);
    setTimeout(() => void runDiscoveryPass(), 5_000);
  }, env.dexDiscoveryPassTimeoutMs);

  await runtimeSafetyService.heartbeat("token-discovery", "RUNNING", { passId }).catch(() => undefined);

  try {
    const [persistedSourcePerformance, poolAtStart] = await Promise.all([
      candidateDiscoveryHealthService.sourcePerformance().catch(() => []),
      candidatePoolService.composition()
    ]);
    assertPassActive(passId, controller.signal);
    for (const stats of persistedSourcePerformance) sourcePerformance.set(stats.source, stats);
    const recoveryMode = (poolAtStart.active ?? 0) < ACTIVE_POOL_FLOOR ||
      poolAtStart.freshUnder6h < FRESH_POOL_TARGET ||
      poolAtStart.effectiveQualified < EFFECTIVE_QUALIFIED_FLOOR;
    const baselineQueries = rotatingQueries[queryRotation % rotatingQueries.length];
    queryRotation += 1;
    const narrative = await activeNarrativeDiscovery().catch(() => ({
      queries: [],
      events: [],
      limit: 0,
      mode: "DISABLED" as const,
      reason: "Narrative policy could not be evaluated; fail-closed fallback is active.",
      minimumComparableTrades: 25,
      maximumCohortTrades: 50,
      narrative: { completedTrades: 0, expectancyUsd: null, averageReturnPct: null, maxDrawdownPct: null, winRate: null },
      regular: { completedTrades: 0, expectancyUsd: null, averageReturnPct: null, maxDrawdownPct: null, winRate: null },
      discovery: { exactAssociatedTokens12h: 0, qualifiedTokens12h: 0, qualificationRate: null }
    }));
    assertPassActive(passId, controller.signal);
    const v8NeedsRecovery = (poolAtStart.v8LowCapProspects ?? 0) < 10;
    const candidateQueries = Array.from(new Set(recoveryMode
      ? [...(v8NeedsRecovery ? v8EarlyLaunchQueries : []), ...baselineQueries, ...recoveryQueries, ...rotatingQueries.flat(), ...narrative.queries]
      : [...(v8NeedsRecovery ? v8EarlyLaunchQueries.slice(queryRotation % 2, queryRotation % 2 + 2) : []), ...baselineQueries, ...narrative.queries]
    ));
    const queries = candidateQueries
      .filter((query) => !sourceCoolingDown(`search:${query}`))
      .slice(0, recoveryMode ? 10 : 4);
    const discoveredEvents = await dexScreenerClient.discoverSolanaEvents(queries, {
      recoveryMode,
      signal: controller.signal
    });
    assertPassActive(passId, controller.signal);
    const mergedEvents = new Map<string, DexDiscoveryEvent>();
    for (const event of [...narrative.events, ...discoveredEvents]) {
      const key = event.tokenAddress.toLowerCase();
      const existingEvent = mergedEvents.get(key);
      mergedEvents.set(key, existingEvent
        ? {
            ...existingEvent,
            sources: Array.from(new Set([...existingEvent.sources, ...event.sources]))
          }
        : event);
    }
    const events = Array.from(mergedEvents.values());
    const eventAddresses = events.map((event) => event.tokenAddress);
    const [existing, recentlyEvaluated] = await Promise.all([
      prisma.token.findMany({
        where: { tokenAddress: { in: eventAddresses } },
        select: { tokenAddress: true, createdAt: true }
      }),
      prisma.$queryRaw<Array<{ tokenAddress: string }>>`
        SELECT health.token_address AS "tokenAddress"
        FROM candidate_discovery_health health
        WHERE health.token_address=ANY(${eventAddresses}::text[])
          AND health.last_evaluated_at>=now()-(${RECENT_EVALUATION_EXCLUSION_MINUTES} * interval '1 minute')
          AND NOT EXISTS(
            SELECT 1 FROM candidate_pool_memberships membership
            WHERE lower(membership.token_address)=lower(health.token_address)
              AND membership.state='TRADE_PROTECTED'
          )
      `
    ]);
    assertPassActive(passId, controller.signal);
    const existingByAddress = new Map(existing.map((token) => [token.tokenAddress.toLowerCase(), token]));
    const recentlyEvaluatedAddresses = new Set(recentlyEvaluated.map((row) => row.tokenAddress.toLowerCase()));
    const enrichmentEligibleEvents = excludeRecentlyEvaluatedEvents(events, recentlyEvaluatedAddresses);
    const existingAddressSet = new Set(existingByAddress.keys());
    const prioritizedEvents = recoveryMode
      ? prioritizeRecoveryEvents(enrichmentEligibleEvents, existingAddressSet)
      : [...enrichmentEligibleEvents].sort((a, b) =>
          Number(existingAddressSet.has(a.tokenAddress.toLowerCase())) -
            Number(existingAddressSet.has(b.tokenAddress.toLowerCase())) ||
          sourcePriority(b.sources) - sourcePriority(a.sources)
        );
    const enrichmentLimit = recoveryMode ? RECOVERY_ENRICHMENT_LIMIT : DISCOVERY_ENRICHMENT_LIMIT;
    const laneSelection = selectByLane(prioritizedEvents, enrichmentLimit, narrative.limit);
    const selectedEvents = laneSelection.selected;
    const v8SourceEvents = selectedEvents.filter(isV8DiscoverySource);
    const narrativeEvents = selectedEvents.filter((event) => discoveryLane(event) === "narrative");
    const enrichmentBatches = chunks(selectedEvents, ENRICHMENT_BATCH_SIZE);
    const enriched: NormalizedDexPair[] = [];
    const attemptedEvents: DexDiscoveryEvent[] = [];
    const eventsByAddress = new Map(selectedEvents.map((event) => [event.tokenAddress.toLowerCase(), event]));
    const selectedFreshByAddress = new Map<string, NormalizedDexPair>();
    const successfullyStoredAddresses = new Set<string>();
    let stored = 0;
    let genuinelyNew = 0;
    let refreshed = 0;
    let failed = 0;
    let recoveryTargetReached = false;
    for (const batch of enrichmentBatches) {
      assertPassActive(passId, controller.signal);
      attemptedEvents.push(...batch);
      let batchEnriched: NormalizedDexPair[];
      try {
        batchEnriched = await dexScreenerClient.enrichTokenBatch(
          env.alertChainId,
          batch.map((event) => event.tokenAddress),
          controller.signal
        );
      } catch (error) {
        assertPassActive(passId, controller.signal);
        failed += batch.length;
        logger.warn("[DEX_DISCOVERY_BATCH_ABORTED]", {
          passId,
          batchSize: batch.length,
          error: error instanceof Error ? error.message : "Unknown enrichment batch error"
        });
        continue;
      }
      assertPassActive(passId, controller.signal);
      enriched.push(...batchEnriched);
      const batchFresh = batchEnriched.filter((pair) => {
        const age = ageMinutes(pair);
        return age !== null && age >= env.minPairAgeMinutes && age <= env.maxPairAgeHours * 60;
      });
      const batchQualified = batchFresh.filter(isQualifiedCandidate);
      const qualifiedAddresses = new Set(batchQualified.map((pair) => pair.tokenAddress.toLowerCase()));
      const batchWarmup = batchFresh.filter((pair) => {
        if (qualifiedAddresses.has(pair.tokenAddress.toLowerCase())) return false;
        const marketCap = pair.marketCap ?? pair.fdv ?? 0;
        const regularWarmup = marketCap >= env.minMarketCapUsd && marketCap <= env.maxBuyMarketCapUsd &&
          (pair.liquidityUsd ?? 0) >= env.minLiquidityUsd * 0.7 && pair.volume5m >= env.minVolume5mUsd * 0.5 &&
          pair.buys5m + pair.sells5m >= Math.max(5, Math.floor(env.min5mTxns / 2));
        return regularWarmup || isV8WarmupProspect(pair);
      });
      const batchSelected = [...batchQualified, ...batchWarmup]
        .sort((a, b) =>
          v8EarlyLaunchPriority(b) - v8EarlyLaunchPriority(a) ||
          Number(isV5DiscoveryProspect(b)) - Number(isV5DiscoveryProspect(a)) ||
          Number(isV8DiscoveryProspect(b)) - Number(isV8DiscoveryProspect(a)) ||
          activityRank(b) - activityRank(a)
        );
      for (const pair of batchSelected) {
        const key = pair.tokenAddress.toLowerCase();
        if (selectedFreshByAddress.has(key)) continue;
        selectedFreshByAddress.set(key, pair);
        try {
          await persistFreshCandidate(pair, eventsByAddress.get(key));
          assertPassActive(passId, controller.signal);
          successfullyStoredAddresses.add(key);
          stored += 1;
          if (existingByAddress.has(key)) refreshed += 1;
          else genuinelyNew += 1;
        } catch (error) {
          failed += 1;
          logger.warn("[DEX_FRESH_CANDIDATE_STORE_FAILED]", {
            tokenAddress: pair.tokenAddress,
            pairAddress: pair.pairAddress,
            error: error instanceof Error ? error.message : "Unknown candidate persistence error"
          });
        }
      }
      if (recoveryMode) {
        const currentPool = await candidatePoolService.composition();
        assertPassActive(passId, controller.signal);
        recoveryTargetReached = (currentPool.active ?? 0) >= ACTIVE_POOL_FLOOR &&
          currentPool.freshUnder6h >= FRESH_POOL_TARGET &&
          currentPool.effectiveQualified >= EFFECTIVE_QUALIFIED_FLOOR;
        if (recoveryTargetReached) break;
      }
    }
    const freshByAge = enriched.filter((pair) => {
      const age = ageMinutes(pair);
      return age !== null && age >= env.minPairAgeMinutes && age <= env.maxPairAgeHours * 60;
    });
    const qualifiedFresh = freshByAge.filter(isQualifiedCandidate);
    const qualifiedAddressSet = new Set(qualifiedFresh.map((pair) => pair.tokenAddress.toLowerCase()));
    const warmupFresh = Array.from(selectedFreshByAddress.values())
      .filter((pair) => !qualifiedAddressSet.has(pair.tokenAddress.toLowerCase()));
    const selectedFresh = Array.from(selectedFreshByAddress.values());
    const v5Prospects = selectedFresh.filter(isV5DiscoveryProspect);
    const v8Prospects = selectedFresh.filter(isV8DiscoveryProspect);
    const v8WarmupProspects = selectedFresh.filter(isV8WarmupProspect);
    const sourcePassStats = new Map<string, { observed: Set<string>; fresh: Set<string>; qualified: Set<string>; uniqueQualified: Set<string> }>();
    for (const event of attemptedEvents) {
      for (const source of event.sources) {
        const stats = sourcePassStats.get(source) ?? {
          observed: new Set(), fresh: new Set(), qualified: new Set(), uniqueQualified: new Set()
        };
        stats.observed.add(event.tokenAddress.toLowerCase());
        sourcePassStats.set(source, stats);
      }
    }
    for (const pair of freshByAge) {
      const event = eventsByAddress.get(pair.tokenAddress.toLowerCase());
      for (const source of event?.sources ?? []) sourcePassStats.get(source)?.fresh.add(pair.tokenAddress.toLowerCase());
    }
    for (const pair of qualifiedFresh) {
      const event = eventsByAddress.get(pair.tokenAddress.toLowerCase());
      for (const source of event?.sources ?? []) {
        const stats = sourcePassStats.get(source);
        stats?.qualified.add(pair.tokenAddress.toLowerCase());
        if (!existingByAddress.has(pair.tokenAddress.toLowerCase())) stats?.uniqueQualified.add(pair.tokenAddress.toLowerCase());
      }
    }
    for (const [source, stats] of sourcePassStats) {
      const rolling = sourcePerformance.get(source) ?? {
        observed: 0, uniqueObserved: 0, fresh: 0, qualified: 0, uniqueQualified: 0, cooldownUntil: null
      };
      rolling.observed += stats.observed.size;
      rolling.uniqueObserved += stats.observed.size;
      rolling.fresh += stats.fresh.size;
      rolling.qualified += stats.qualified.size;
      rolling.uniqueQualified += stats.uniqueQualified.size;
      sourcePerformance.set(source, rolling);
    }
    const enrichedByAddress = new Map(enriched.map((pair) => [pair.tokenAddress.toLowerCase(), pair]));
    await candidateDiscoveryHealthService.recordSources(selectedEvents.flatMap((event) => {
      const pair = enrichedByAddress.get(event.tokenAddress.toLowerCase());
      if (!pair) return [];
      const age = ageMinutes(pair);
      const isFresh = age !== null && age <= 6 * 60;
      const qualified = isQualifiedCandidate(pair);
      return event.sources.map((source) => ({
        source, tokenAddress: event.tokenAddress, fresh: isFresh, qualified
      }));
    })).catch((error) => logger.warn("[DISCOVERY_SOURCE_PERSIST_FAILED]", {
      error: error instanceof Error ? error.message : "Unknown source persistence error"
    }));
    const discoveredSourceAddresses = new Map<string, Set<string>>();
    for (const event of events) {
      for (const source of event.sources) {
        const addresses = discoveredSourceAddresses.get(source) ?? new Set<string>();
        addresses.add(event.tokenAddress.toLowerCase());
        discoveredSourceAddresses.set(source, addresses);
      }
    }
    await candidateDiscoveryHealthService.recordSourceCycles(Array.from(discoveredSourceAddresses.entries()).map(([source, addresses]) => ({
      source,
      observed: addresses.size,
      newQualified: sourcePassStats.get(source)?.uniqueQualified.size ?? 0,
      existingResults: Array.from(addresses).filter((address) => existingByAddress.has(address)).length,
      historicallyRepetitiveAndUnproductive: historicallyRepetitiveAndUnproductive(sourcePerformance.get(source)),
      cooldownEligible: sourceCooldownEligible(sourcePerformance.get(source))
    }))).catch((error) => logger.warn("[DISCOVERY_SOURCE_HEALTH_PERSIST_FAILED]", {
      error: error instanceof Error ? error.message : "Unknown source-health error"
    }));
    const attemptedAddresses = new Set(attemptedEvents.map((event) => event.tokenAddress.toLowerCase()));
    const selectedAddresses = new Set(selectedEvents.map((event) => event.tokenAddress.toLowerCase()));
    const discoveredButNotEnriched = {
      total: events.filter((event) => !enrichedByAddress.has(event.tokenAddress.toLowerCase())).length,
      outsideControlledLimit: events.filter((event) => !selectedAddresses.has(event.tokenAddress.toLowerCase())).length,
      targetReachedBeforeAttempt: selectedEvents.filter((event) =>
        !attemptedAddresses.has(event.tokenAddress.toLowerCase())
      ).length,
      attemptedWithoutPairData: attemptedEvents.filter((event) =>
        !enrichedByAddress.has(event.tokenAddress.toLowerCase())
      ).length
    };
    const [poolPrune, breakoutMonitor] = await Promise.all([
      candidatePoolService.prune({ narrativePoolLimit: narrative.limit }),
      persistentBreakoutMonitor()
    ]);
    assertPassActive(passId, controller.signal);
    const marketCapPassed = freshByAge.filter((pair) => {
      const marketCap = pair.marketCap ?? pair.fdv ?? 0;
      return marketCap >= env.minMarketCapUsd && marketCap <= env.maxBuyMarketCapUsd;
    });
    const liquidityPassed = marketCapPassed.filter((pair) => (pair.liquidityUsd ?? 0) >= env.minLiquidityUsd);
    const selectedLaneCounts = selectedEvents.reduce<Record<string, number>>((counts, event) => {
      const lane = discoveryLane(event);
      counts[lane] = (counts[lane] ?? 0) + 1;
      return counts;
    }, {});
    const selectedTokenAddresses = selectedEvents.map((event) => event.tokenAddress);
    const v4Rows = selectedTokenAddresses.length === 0 ? [{ count: 0 }] : await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT count(DISTINCT token_address)::int AS count
      FROM shadow_strategy_results
      WHERE token_address = ANY(${selectedTokenAddresses}::text[])
        AND estimated_difference_json -> 'evaluation' ->> 'decisionSchemaVersion' = 'v4-measured-data-lifecycle-v2'
    `;
    const v4PreviouslyEvaluated = v4Rows[0]?.count ?? 0;
    const sourceYield = Array.from(sourcePassStats.entries()).map(([source, stats]) => ({
      source,
      observed: stats.observed.size,
      fresh: stats.fresh.size,
      qualified: stats.qualified.size,
      uniqueQualified: stats.uniqueQualified.size,
      rollingPriority: Number(sourcePriority([source]).toFixed(4)),
      coolingDown: sourceCoolingDown(source)
    }));
    const v8Funnel = {
      sourceEventsSelected: v8SourceEvents.length,
      enrichedBandMatches: enriched.filter((pair) => {
        const cap = pair.marketCap ?? pair.fdv ?? 0;
        return cap >= 40_000 && cap <= 100_000;
      }).length,
      liquidityRatioPassed: enriched.filter((pair) => {
        const cap = pair.marketCap ?? pair.fdv ?? 0;
        return cap >= 40_000 && cap <= 100_000 && (pair.liquidityUsd ?? 0) >= cap * 0.10;
      }).length,
      warmupEligible: v8Prospects.length,
      approachingBandWarmup: v8WarmupProspects.length,
      stored: v8WarmupProspects.filter((pair) => successfullyStoredAddresses.has(pair.tokenAddress.toLowerCase())).length
    };
    const funnel = {
      discovered: events.length,
      selectedForEnrichment: attemptedEvents.length,
      enriched: enriched.length,
      ageValid: freshByAge.length,
      marketCapPassed: marketCapPassed.length,
      liquidityPassed: liquidityPassed.length,
      activityPassed: qualifiedFresh.length,
      stored,
      genuinelyNew,
      v4PreviouslyEvaluated
    };
    await candidateDiscoveryHealthService.recordFunnel({
      recoveryMode,
      ...funnel,
      laneCounts: selectedLaneCounts,
      sourceCounts: { ...Object.fromEntries(sourceYield.map((row) => [row.source, row])), _v8: v8Funnel }
    }).catch((error) => logger.warn("[DISCOVERY_FUNNEL_PERSIST_FAILED]", {
      error: error instanceof Error ? error.message : "Unknown funnel persistence error"
    }));
    assertPassActive(passId, controller.signal);
    logger.info("[DEX_FRESH_CANDIDATE_DISCOVERY]", {
      recovery: {
        enabled: recoveryMode,
        reason: recoveryMode
          ? `Pool below target at start (${poolAtStart.active ?? 0}/${ACTIVE_POOL_FLOOR} active, ${poolAtStart.freshUnder6h}/${FRESH_POOL_TARGET} fresh, ${poolAtStart.effectiveQualified}/${EFFECTIVE_QUALIFIED_FLOOR} effective).`
          : "Pool targets satisfied.",
        poolAtStart,
        targetReached: recoveryTargetReached,
        sourceQueriesExhausted: attemptedEvents.length === events.length,
        controlledEnrichmentLimit: enrichmentLimit
      },
      events: events.length,
      selectedForEnrichment: attemptedEvents.length,
      discoveredButNotEnriched,
      recentlyEvaluatedExcluded: recentlyEvaluatedAddresses.size,
      narrativeLaneCandidates: narrativeEvents.length,
      v5ProspectLaneCandidates: v5Prospects.length,
      v5ProspectLaneLimit: 20,
      v8ProspectLaneCandidates: v8Prospects.length,
      v8ApproachingBandWarmupCandidates: v8WarmupProspects.length,
      v8ProspectLaneLimit: 30,
      v8DiscoveryRecoveryEnabled: v8NeedsRecovery,
      v8Funnel,
      v5ProspectSelectionAddsDexRequests: false,
      narrativeLaneLimit: narrative.limit,
      narrativeLaneMode: narrative.mode,
      narrativeLaneReason: narrative.reason,
      laneLimits: laneSelection.laneLimits,
      laneCounts: selectedLaneCounts,
      narrativePerformance: {
        narrative: narrative.narrative,
        regular: narrative.regular,
        discovery: narrative.discovery,
        minimumComparableTrades: narrative.minimumComparableTrades,
        maximumCohortTrades: narrative.maximumCohortTrades
      },
      maxCandidatesPerNarrative: MAX_CANDIDATES_PER_NARRATIVE,
      normalLaneCandidates: Math.max(0, attemptedEvents.length - narrativeEvents.length),
      enrichmentBatches: Math.ceil(attemptedEvents.length / ENRICHMENT_BATCH_SIZE),
      queries,
      enriched: enriched.length,
      freshByAge: freshByAge.length,
      qualified: qualifiedFresh.length,
      warmupEligible: warmupFresh.length,
      selectedFresh: selectedFresh.length,
      fresh: selectedFresh.length,
      stored,
      genuinelyNew,
      refreshed,
      failed,
      funnel,
      sourceYield,
      poolPrune,
      breakoutMonitor,
      genericTelegramAlertsSent: 0
    });
    await runtimeSafetyService.heartbeat("token-discovery", "OK", {
      passId,
      durationMs: Date.now() - startedAt,
      funnelCreated: true
    }).catch(() => undefined);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown DEX discovery error";
    logger.error("[DEX_DISCOVERY_ERROR]", { passId, timedOut, error: message });
    if (!timedOut) {
      await runtimeSafetyService.heartbeat("token-discovery", "ERROR", {
        passId,
        reason: "PASS_ERROR",
        error: message
      }).catch(() => undefined);
    }
  } finally {
    clearTimeout(timeout);
    if (activePassId === passId) {
      activePassId = null;
      running = false;
    }
  }
}

function startDiscoveryStaleMonitor() {
  if (staleMonitorStarted) return;
  staleMonitorStarted = true;
  setInterval(() => {
    void (async () => {
      const latestFunnelAt = await candidateDiscoveryHealthService.latestFunnelAt();
      const staleForMs = latestFunnelAt ? Date.now() - latestFunnelAt.getTime() : Number.POSITIVE_INFINITY;
      if (staleForMs < env.dexDiscoveryStaleAfterMs) return;
      logger.error("[DEX_DISCOVERY_FUNNEL_STALE]", {
        latestFunnelAt: latestFunnelAt?.toISOString() ?? null,
        staleForMs: Number.isFinite(staleForMs) ? staleForMs : null,
        thresholdMs: env.dexDiscoveryStaleAfterMs,
        running,
        activePassId
      });
      await runtimeSafetyService.heartbeat("token-discovery", "ERROR", {
        reason: "FUNNEL_STALE",
        latestFunnelAt: latestFunnelAt?.toISOString() ?? null,
        staleForMs: Number.isFinite(staleForMs) ? staleForMs : null
      });
      if (!running) void runDiscoveryPass();
    })().catch((error) => logger.warn("[DEX_DISCOVERY_STALE_MONITOR_ERROR]", {
      error: error instanceof Error ? error.message : "Unknown discovery monitor error"
    }));
  }, 60_000);
}

export function startTokenDiscoveryWorker() {
  if (started) return;
  started = true;

  const websocketStatus = dexScreenerWebSocket.start();
  logger.info("[DEX_FRESH_CANDIDATE_DISCOVERY_START]", websocketStatus);

  if (!env.enableDexPollingFallback) return;

  startDiscoveryStaleMonitor();
  void runDiscoveryPass();
  setInterval(() => {
    void runDiscoveryPass();
  }, env.alertDiscoveryIntervalMs);
}
