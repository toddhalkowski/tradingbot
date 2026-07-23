import { extractPostSignals, groupNarratives, narrativeCountQuery } from "../src/services/x/narrativeAnalysis.js";
import type { XPost } from "../src/integrations/x/xApiTypes.js";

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
assert(narrativeCountQuery("AI agents", "technology").includes("\"AI agents\""), "Expected a quoted counts query.");

console.log("X narrative analysis tests passed.");
