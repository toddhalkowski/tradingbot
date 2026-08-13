import {
  detectCoordinatedPromotion,
  exactTokenEvidence,
  extractPostSignals,
  groupNarratives,
  narrativeCountQuery
} from "../src/services/x/narrativeAnalysis.js";
import {
  deduplicateXPosts,
  associatedTokenAddresses,
  augmentWithWatchlistAuthors,
  buildDexFinalistQuery,
  candidateFromPair,
  narrativeFreshness,
  X_BROAD_DISCOVERY_QUERIES,
  X_DISCOVERY_QUERIES,
  X_EXACT_DISCOVERY_QUERIES,
  xDiscoveryQueriesForScan,
  xDiscoveryQueryForScan
} from "../src/services/x/xNarrativeScannerService.js";
import { classifyXAccount } from "../src/services/x/xAccountWatchlistService.js";
import { extractXPostRelationships } from "../src/services/x/xPostRelationshipService.js";
import { calculateAuthorTiming } from "../src/services/x/xAuthorTimingService.js";
import { analyzePostLinks } from "../src/services/x/xSafeLinkService.js";
import { calculateIndependentConvergence } from "../src/services/x/xIndependentConvergenceService.js";
import { rotatingCuratedAccounts, X_CURATED_ACCOUNTS } from "../src/services/x/xCuratedAccountWatchlist.js";
import { estimateCallNetReturn } from "../src/services/x/xCallExecutionCostService.js";
import { calculateBayesianProfileReputation, isProfileMeasurementDue } from "../src/services/x/xProfileReputationService.js";
import { classifyAuthorEvidence } from "../src/services/x/xEvidenceExperimentService.js";
import type { XPost } from "../src/integrations/x/xApiTypes.js";
import type { NormalizedDexPair } from "../src/integrations/dexScreener/dexScreenerTypes.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const posts: XPost[] = [
  {
    id: "1",
    author_id: "author-a",
    text: "AI agents are the Solana narrative today. Watching $ROBOT #AIAgents, not financial advice.",
    created_at: "2026-07-23T12:00:00.000Z",
    public_metrics: { like_count: 10, reply_count: 2, retweet_count: 3, quote_count: 1 }
  },
  {
    id: "2",
    author_id: "author-b",
    text: "More AI agent meme coins appearing on pumpfun. $ROBOT has momentum.",
    created_at: "2026-07-23T12:05:00.000Z",
    public_metrics: { like_count: 5, retweet_count: 1 }
  },
  {
    id: "3",
    author_id: "author-a",
    text: "The animal meme cycle is back with dog and frog coins. $SOL remains the base asset.",
    created_at: "2026-07-23T12:10:00.000Z",
    public_metrics: {}
  }
];

const first = extractPostSignals(posts[0]);
assert(first.cashtags.includes("ROBOT"), "Expected $ROBOT to be extracted.");
assert(!first.cashtags.includes("SOL"), "Expected $SOL to be excluded as a base asset.");
assert(first.narratives.some((item) => item.displayName === "AI agents"), "Expected AI narrative.");
assert(first.engagement === 22, "Expected weighted engagement calculation.");

const grouped = groupNarratives(posts);
const ai = grouped.narratives.find((item) => item.displayName === "AI agents");
assert(ai?.mentionCount === 2, "Expected two AI narrative mentions.");
assert(ai?.uniqueAuthorCount === 2, "Expected two unique AI authors.");
assert(ai?.cashtags.includes("ROBOT"), "Expected narrative token association.");
const robot = grouped.narratives.find((item) => item.displayName === "$ROBOT");
assert(robot, "Expected an exact-token narrative.");
const evidence = exactTokenEvidence(robot);
assert(evidence.symbol === "ROBOT", "Expected exact cashtag association.");
assert(evidence.exactAuthorCount === 2, "Expected two exact-token authors.");
assert(exactTokenEvidence(ai!).confirmedAddresses.length === 0, "Broad themes must not confirm contracts.");
const exactAddress = "So11111111111111111111111111111111111111112";
const addressNarrative = groupNarratives([
  { ...posts[0], id: "address-1", author_id: "address-author-a", text: `CA: ${exactAddress}` },
  { ...posts[1], id: "address-2", author_id: "address-author-b", text: `Contract address ${exactAddress}` }
]).narratives.find((item) => item.displayName === exactAddress);
assert(addressNarrative, "Exact contract addresses must create token-level narratives without requiring a cashtag.");
assert(exactTokenEvidence(addressNarrative).confirmedAddresses.includes(exactAddress), "Two independent exact-address authors must confirm the contract.");
assert(
  associatedTokenAddresses({
    category: "token",
    confirmedAddresses: [exactAddress],
    symbol: null,
    exactAuthorCount: 2,
    candidates: [{ tokenAddress: exactAddress }],
    ambiguousSymbols: []
  }).includes(exactAddress),
  "A confirmed exact address must persist even when its DEX candidate fails preliminary trading checks."
);
assert(
  associatedTokenAddresses({
    category: "token",
    confirmedAddresses: [],
    symbol: "ROBOT",
    exactAuthorCount: 2,
    candidates: [{ tokenAddress: exactAddress }],
    ambiguousSymbols: []
  }).includes(exactAddress),
  "A multi-author unambiguous cashtag must persist its resolved contract."
);
assert(
  associatedTokenAddresses({
    category: "token",
    confirmedAddresses: [],
    symbol: "ROBOT",
    exactAuthorCount: 2,
    candidates: [{ tokenAddress: exactAddress }],
    ambiguousSymbols: ["ROBOT"]
  }).length === 0,
  "An ambiguous cashtag must not persist a contract association."
);
assert(narrativeCountQuery("AI agents", "technology").includes("\"AI agents\""), "Expected a quoted counts query.");
assert(new Set(X_DISCOVERY_QUERIES).size === 4, "Expected four distinct cost-neutral discovery queries.");
assert(xDiscoveryQueryForScan(0) !== xDiscoveryQueryForScan(1), "Expected consecutive scans to rotate queries.");
assert(xDiscoveryQueryForScan(4) === xDiscoveryQueryForScan(0), "Expected deterministic query rotation.");
assert(X_BROAD_DISCOVERY_QUERIES.length === 2, "Expected two rotating broad narrative queries.");
assert(X_EXACT_DISCOVERY_QUERIES.length === 2, "Expected two rotating exact-token queries.");
assert(
  xDiscoveryQueriesForScan(0).broad !== xDiscoveryQueriesForScan(1).broad &&
  xDiscoveryQueriesForScan(0).exact !== xDiscoveryQueriesForScan(1).exact,
  "Expected both ten-post query lanes to rotate on consecutive scans."
);
const finalistQuery = buildDexFinalistQuery([{ tokenAddress: exactAddress, symbol: "ROBOT" }]);
assert(finalistQuery?.includes(exactAddress) && finalistQuery.includes("$ROBOT"), "DEX finalists must be batch-checked by exact contract and cashtag.");
const freshness = narrativeFreshness([
  { post: { ...posts[0], created_at: "2026-08-03T04:30:00.000Z" } },
  { post: { ...posts[1], created_at: "2026-08-03T01:30:00.000Z" } }
], Date.parse("2026-08-03T05:00:00.000Z"));
assert(freshness.within3h === 1 && freshness.within6h === 2, "Narrative freshness must distinguish the 3h and 6h evidence bands.");
assert(freshness.weightedMentions === 1.7, "The 3-6h evidence band must retain reduced weight instead of full weight.");

const candidateFixture: NormalizedDexPair = {
  chainId: "solana", pairAddress: "pair", tokenAddress: "token", tokenName: "Token", tokenSymbol: "TOK",
  priceUsd: 1, liquidityUsd: 20_000, liquidityBase: null, liquidityQuote: null, fdv: 100_000,
  marketCap: 100_000, volume5m: 2_000, volume1h: 10_000, volume6h: 20_000, volume24h: 30_000,
  buys5m: 12, sells5m: 5, buys1h: 30, sells1h: 20, buys24h: 100, sells24h: 80,
  priceChange5m: 5, priceChange1h: 10, priceChange6h: 15, priceChange24h: 20, boostAmount: 0,
  pairCreatedAt: new Date(Date.now() - 60 * 60_000), websiteUrl: "https://example.test", rawPayload: {}
};
assert(candidateFromPair(candidateFixture).freshnessBand === "PREFERRED", "A one-hour candidate should be preferred.");
assert(candidateFromPair({ ...candidateFixture, pairCreatedAt: new Date(Date.now() - 25 * 3_600_000) }).scamFlags.includes("pair_older_than_24h_watch_only"), "Pairs older than 24 hours must be watch-only.");
assert(candidateFromPair({ ...candidateFixture, marketCap: 70_000 }).scamFlags.includes("market_cap_below_$75k"), "Narrative candidates must meet the $75K market-cap floor.");
assert(candidateFromPair({ ...candidateFixture, priceChange5m: -20 }).scamFlags.includes("active_5m_price_collapse"), "Active five-minute crashes must be rejected.");
assert(candidateFromPair({ ...candidateFixture, priceChange5m: 81 }).scamFlags.includes("overextended_5m_price_spike"), "Five-minute gains above 80% must be rejected as overextended.");
const measurementNow = Date.parse("2026-08-01T07:10:00Z");
assert(isProfileMeasurementDue(new Date("2026-08-01T06:00:00Z"), measurementNow, 1), "A 70-minute-old call must be eligible for its one-hour target.");
assert(!isProfileMeasurementDue(new Date("2026-08-01T06:00:00Z"), Date.parse("2026-08-01T07:16:00Z"), 1), "A call outside the 15-minute target window must not use a delayed quote.");
assert(isProfileMeasurementDue(new Date("2026-08-01T07:00:00Z"), Date.parse("2026-08-01T07:05:30Z"), 5 / 60), "A one-minute scheduler tick shortly after the five-minute target must be eligible.");
assert(!isProfileMeasurementDue(new Date("2026-08-01T07:00:00Z"), Date.parse("2026-08-01T07:04:59Z"), 5 / 60), "A five-minute horizon must never be measured early.");
assert(
  xDiscoveryQueriesForScan(2).broad === xDiscoveryQueriesForScan(0).broad &&
  xDiscoveryQueriesForScan(2).exact === xDiscoveryQueriesForScan(0).exact,
  "Expected each two-query lane to repeat after two scans."
);
assert(
  deduplicateXPosts([posts[0], posts[1], { ...posts[0] }]).length === 2,
  "Overlapping broad and exact search results must not inflate narrative evidence."
);
assert(
  calculateBayesianProfileReputation({
    measuredCallCount: 1,
    winningCallCount: 1,
    averageReturn24h: 105
  }) <= 49,
  "One measured win must remain below positive-credibility status."
);
assert(
  calculateBayesianProfileReputation({
    measuredCallCount: 6,
    winningCallCount: 6,
    averageReturn24h: 40
  }) <= 69,
  "Profiles below ten measured calls must not receive strong credibility."
);
assert(
  augmentWithWatchlistAuthors(X_BROAD_DISCOVERY_QUERIES[0], ["@earlyCaller"]).includes("from:earlyCaller"),
  "The existing broad search must include monitored authors without adding a paid query lane."
);
assert(classifyXAccount({
  measuredCallCount: 12, winningCallCount: 8, losingCallCount: 3, accuracyPercent: 66.7,
  averageReturn24h: 18, reputationScore: 74, peakAdjacentCount: 0,
  rugExposureCount: 0, coordinatedPromotionCount: 0
}).group === "PROVEN", "A strong account with at least ten measured calls should become proven.");
assert(classifyXAccount({
  measuredCallCount: 4, winningCallCount: 2, losingCallCount: 1, accuracyPercent: 50,
  averageReturn24h: 9, reputationScore: 49, peakAdjacentCount: 0,
  rugExposureCount: 0, coordinatedPromotionCount: 0
}).group === "LEARNING", "A promising account with limited evidence should remain learning-only.");
assert(classifyXAccount({
  measuredCallCount: 8, winningCallCount: 1, losingCallCount: 6, accuracyPercent: 12.5,
  averageReturn24h: -22, reputationScore: 20, peakAdjacentCount: 1,
  rugExposureCount: 1, coordinatedPromotionCount: 0
}).group === "LATE_OR_RISKY", "Repeatedly poor or risky accounts should become negative evidence.");

const coordinated = groupNarratives([
  { ...posts[0], id: "4", author_id: "author-c", text: "This exact promotional sentence is definitely going to the moon $ROBOT" },
  { ...posts[1], id: "5", author_id: "author-d", text: "This exact promotional sentence is definitely going to the moon $ROBOT" }
]);
const coordinatedRobot = coordinated.narratives.find((item) => item.displayName === "$ROBOT");
assert(
  coordinatedRobot && detectCoordinatedPromotion(coordinatedRobot.posts).includes("coordinated_duplicate_text"),
  "Expected copied promotion from multiple authors to be flagged."
);

const quoteRelationships = extractXPostRelationships({
  post: {
    ...posts[0], id: "quote-post", conversation_id: "conversation-1",
    referenced_tweets: [{ type: "quoted", id: "original-post" }],
    entities: { mentions: [{ username: "calledAccount" }] }
  },
  referencedPosts: [{ ...posts[1], id: "original-post", author_id: "quoted-author" }],
  users: [{ id: "mentioned-author", username: "calledAccount" }]
});
assert(quoteRelationships.postType === "QUOTE", "Quoted posts must be classified separately from originals.");
assert(quoteRelationships.quotedAccountId === "quoted-author", "Quoted-post authors must be persisted.");
assert(quoteRelationships.mentionedAccountIds.includes("mentioned-author"), "Mentioned accounts must resolve through response expansions.");
assert(quoteRelationships.referencedPostIds.includes("original-post"), "Referenced post IDs must be retained.");

const replyRelationships = extractXPostRelationships({
  post: { ...posts[0], id: "reply-post", in_reply_to_user_id: "parent-author", referenced_tweets: [{ type: "replied_to", id: "parent-post" }] }
});
assert(replyRelationships.postType === "REPLY" && replyRelationships.repliedToAccountId === "parent-author", "Replies must retain their parent account relationship.");

const mentionedAt = new Date("2026-08-05T12:00:00.000Z");
const timingPoint = (minutes: number, priceUsd: number, volume5m: number, buys5m = 14, sells5m = 6) => ({
  observedAt: new Date(mentionedAt.getTime() + minutes * 60_000), priceUsd, volume5m,
  buys5m, sells5m, liquidityUsd: 20_000
});
const earlyTiming = calculateAuthorTiming({
  mentionedAt, coordinated: false,
  points: [timingPoint(-30, 0.9, 400), timingPoint(0, 1, 500), timingPoint(10, 1.02, 700), timingPoint(30, 1.1, 1_500)]
});
assert(earlyTiming.classification === "EARLY_DISCOVERY" && earlyTiming.minutesToBreakout === 30, "A post preceding a later verified breakout must be early discovery.");
const confirmationTiming = calculateAuthorTiming({
  mentionedAt, coordinated: false,
  points: [timingPoint(-20, 0.98, 450), timingPoint(0, 1, 500), timingPoint(5, 1.1, 1_500), timingPoint(20, 1.2, 2_000)]
});
assert(confirmationTiming.classification === "BREAKOUT_CONFIRMATION", "A post coinciding with a verified breakout must be breakout confirmation.");
const peakTiming = calculateAuthorTiming({
  mentionedAt, coordinated: false,
  points: [timingPoint(-30, 0.6, 300), timingPoint(0, 1, 2_000), timingPoint(10, 0.98, 1_000), timingPoint(30, 0.75, 500, 3, 15)]
});
assert(peakTiming.classification === "PEAK_ADJACENT", "A post near the peak after a major prior move must be peak-adjacent.");
const coordinatedTiming = calculateAuthorTiming({
  mentionedAt, coordinated: true,
  points: [timingPoint(-10, 0.98, 400), timingPoint(0, 1, 500), timingPoint(10, 1.05, 800), timingPoint(30, 1.1, 1_200)]
});
assert(coordinatedTiming.classification === "COORDINATED_PROMOTER", "Measured coordination must override optimistic timing labels.");

const safeLinks = analyzePostLinks("See https://bit.ly/example and https://alpha.example/call?utm_source=x");
assert(safeLinks.linkDomains.includes("bit.ly"), "Safe-link analysis must extract domains without opening them.");
assert(safeLinks.linkSafetyFlags.includes("url_shortener:bit.ly"), "Known URL shorteners must be flagged.");
assert(safeLinks.linkFingerprints.length === 2, "Links must be represented by non-executable fingerprints.");

const convergence = calculateIndependentConvergence({
  posts: [
    {
      postId: "convergence-1", authorId: "trusted-a", text: `Early exact mint ${exactAddress} https://alpha.example/call`,
      postType: "ORIGINAL", postCreatedAt: new Date("2026-08-05T12:00:00Z"),
      ...analyzePostLinks("https://alpha.example/call")
    },
    {
      postId: "convergence-2", authorId: "trusted-b", text: `Independent thesis for ${exactAddress}`,
      postType: "ORIGINAL", postCreatedAt: new Date("2026-08-05T12:20:00Z"),
      ...analyzePostLinks("")
    },
    {
      postId: "convergence-3", authorId: "reply-c", text: `Replying about ${exactAddress}`,
      postType: "REPLY", postCreatedAt: new Date("2026-08-05T12:25:00Z"),
      ...analyzePostLinks("")
    }
  ],
  reputations: [
    { authorId: "trusted-a", measuredCallCount: 12, reputationScore: 75, watchlistGroup: "PROVEN" },
    { authorId: "trusted-b", measuredCallCount: 2, reputationScore: 49, watchlistGroup: "LEARNING" }
  ],
  breakoutAt: new Date("2026-08-05T12:40:00Z")
});
assert(convergence.independentAuthorCount === 2, "Only independent original authors must count toward convergence.");
assert(convergence.excludedReplyQuoteCount === 1, "Replies and quotes must be recorded but excluded from independence.");
assert(convergence.relativeToBreakout === "BEFORE_BREAKOUT", "Convergence timing must be compared with the measured breakout.");

const copiedConvergence = calculateIndependentConvergence({
  posts: [
    {
      postId: "copy-1", authorId: "copy-a", text: "Buy this exact token now because it will absolutely moon",
      postType: "ORIGINAL", postCreatedAt: new Date("2026-08-05T12:00:00Z"), ...analyzePostLinks("https://promo.example/same")
    },
    {
      postId: "copy-2", authorId: "copy-b", text: "Buy this exact token now because it will absolutely moon",
      postType: "ORIGINAL", postCreatedAt: new Date("2026-08-05T12:03:00Z"), ...analyzePostLinks("https://promo.example/same")
    }
  ],
  reputations: [], breakoutAt: null
});
assert(copiedConvergence.independentAuthorCount === 0, "Copied promotional text must not count as genuine independent convergence.");
assert(copiedConvergence.convergenceScore < convergence.convergenceScore, "Duplicate text and shared links must reduce convergence score.");
assert(X_CURATED_ACCOUNTS.length === 40, "The complete learning watchlist must contain all forty supplied accounts.");
assert(X_CURATED_ACCOUNTS.filter((account) => account.role === "EXACT_MINT_CANDIDATE").length === 10, "Ten supplied accounts must remain exact-mint candidates.");
assert(X_CURATED_ACCOUNTS.filter((account) => account.role === "NARRATIVE_CONFIRMATION").length === 10, "Ten supplied accounts must remain narrative-confirmation candidates.");
assert(X_CURATED_ACCOUNTS.filter((account) => account.role === "DISCOVERED_CHALLENGER").length === 20, "Twenty alternatives must remain challenger candidates.");
const firstRotation = rotatingCuratedAccounts("EXACT_MINT_CANDIDATE", 6, 0).map((account) => account.username);
const secondRotation = rotatingCuratedAccounts("EXACT_MINT_CANDIDATE", 6, 1).map((account) => account.username);
assert(firstRotation.length === 6 && secondRotation.length === 6, "Each scan must target six exact-mint candidates.");
assert(firstRotation.some((username) => !secondRotation.includes(username)), "Exact-mint candidates must rotate between scans.");
const firstNarrativeRotation = rotatingCuratedAccounts("NARRATIVE_CONFIRMATION", 4, 0).map((account) => account.username);
const secondNarrativeRotation = rotatingCuratedAccounts("NARRATIVE_CONFIRMATION", 4, 1).map((account) => account.username);
assert(firstNarrativeRotation.length === 4 && secondNarrativeRotation.length === 4, "Each scan must target four narrative-confirmation candidates.");
assert(firstNarrativeRotation.some((username) => !secondNarrativeRotation.includes(username)), "Narrative-confirmation candidates must rotate between scans.");
const challengerRotations = Array.from({ length: 10 }, (_, scanIndex) =>
  rotatingCuratedAccounts("DISCOVERED_CHALLENGER", 2, scanIndex).map((account) => account.username)
);
assert(challengerRotations.every((rotation) => rotation.length === 2), "Each scan must target two alternative challengers.");
assert(new Set(challengerRotations.flat()).size === 20, "All twenty challengers must receive one slot across ten scans.");
const costAdjustedCall = estimateCallNetReturn({
  grossReturnPercent: 20, entryLiquidityUsd: 20_000, exitLiquidityUsd: 18_000, positionUsd: 10
});
assert(costAdjustedCall.netReturnPercent < 20, "X call outcomes must deduct round-trip execution costs.");
assert(costAdjustedCall.estimatedRoundTripCostPercent > 0, "X call execution-cost measurement must be positive.");

const learningEvidence = classifyAuthorEvidence({
  measuredCalls: 3, uniqueTokens: 2, reliableAnchorRate: 1, earlyOrConfirmationRate: 1,
  medianNetReturn1h: 12, medianNetReturn6h: 8, severeLossRate: 0, adequateExitRate1h: 1
});
assert(learningEvidence.status === "LEARNING", "Small author samples must remain in learning status.");
const usefulEvidence = classifyAuthorEvidence({
  measuredCalls: 12, uniqueTokens: 7, reliableAnchorRate: 0.9, earlyOrConfirmationRate: 0.6,
  medianNetReturn1h: 5, medianNetReturn6h: 3, severeLossRate: 0.1, adequateExitRate1h: 0.9
});
assert(usefulEvidence.status === "PROVISIONALLY_USEFUL", "Profitable, early and executable prospective evidence should pass provisional gates.");
const lateLosingEvidence = classifyAuthorEvidence({
  measuredCalls: 12, uniqueTokens: 7, reliableAnchorRate: 0.9, earlyOrConfirmationRate: 0.3,
  medianNetReturn1h: 2, medianNetReturn6h: -5, severeLossRate: 0.3, adequateExitRate1h: 0.7
});
assert(lateLosingEvidence.status === "NOT_USEFUL", "Late, losing or illiquid evidence must fail usefulness gates.");
const poorAnchorEvidence = classifyAuthorEvidence({
  measuredCalls: 12, uniqueTokens: 7, reliableAnchorRate: 0.5, earlyOrConfirmationRate: 0.8,
  medianNetReturn1h: 5, medianNetReturn6h: 4, severeLossRate: 0.1, adequateExitRate1h: 0.9
});
assert(poorAnchorEvidence.status === "INSUFFICIENT_DATA_QUALITY", "Unreliable post-time anchors must not produce an author verdict.");

console.log("X narrative analysis tests passed.");
