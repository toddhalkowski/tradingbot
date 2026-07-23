import { isValidSolanaAddress } from "../../utils/solanaAddress.js";
import type { XPost } from "../../integrations/x/xApiTypes.js";

const ignoredCashtags = new Set(["SOL", "BTC", "ETH", "USD", "USDC", "USDT"]);
const ignoredHashtags = new Set(["crypto", "solana", "memecoin", "memecoins", "pumpfun", "altcoins"]);
const themeRules: Array<{ label: string; category: string; terms: string[] }> = [
  { label: "AI agents", category: "technology", terms: ["ai agent", "ai agents", "artificial intelligence", "agentic"] },
  { label: "Animal memes", category: "meme", terms: ["dog", "cat", "frog", "monkey", "ape", "penguin", "bear", "bull", "goat"] },
  { label: "Political memes", category: "current_event", terms: ["president", "election", "politics", "trump", "congress", "government"] },
  { label: "Celebrity memes", category: "celebrity", terms: ["celebrity", "influencer", "rapper", "streamer"] },
  { label: "Gaming memes", category: "gaming", terms: ["gaming", "gamefi", "gamer", "play to earn"] },
  { label: "Internet culture", category: "meme", terms: ["viral", "tiktok", "internet meme", "community meme"] },
  { label: "DeFi narratives", category: "defi", terms: ["defi", "yield", "staking", "liquidity protocol"] },
  { label: "Community takeovers", category: "community", terms: ["cto", "community takeover", "community owned"] }
];

export type ExtractedPost = {
  post: XPost;
  cashtags: string[];
  hashtags: string[];
  tokenAddresses: string[];
  narratives: Array<{ key: string; displayName: string; category: string }>;
  engagement: number;
};

function unique(values: string[]) {
  return Array.from(new Set(values));
}

function keyFor(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export function extractPostSignals(post: XPost): ExtractedPost {
  const textLower = post.text.toLowerCase();
  const cashtags = unique(Array.from(post.text.matchAll(/\$([A-Za-z][A-Za-z0-9]{1,9})\b/g))
    .map((match) => match[1].toUpperCase())
    .filter((symbol) => !ignoredCashtags.has(symbol)));
  const hashtags = unique(Array.from(post.text.matchAll(/#([A-Za-z][A-Za-z0-9_]{2,30})\b/g))
    .map((match) => match[1].toLowerCase())
    .filter((tag) => !ignoredHashtags.has(tag)));
  const tokenAddresses = unique(Array.from(post.text.matchAll(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g))
    .map((match) => match[0])
    .filter(isValidSolanaAddress));
  const narratives = themeRules
    .filter((rule) => rule.terms.some((term) => textLower.includes(term)))
    .map((rule) => ({ key: keyFor(rule.label), displayName: rule.label, category: rule.category }));

  for (const symbol of cashtags) {
    narratives.push({ key: `token_${symbol.toLowerCase()}`, displayName: `$${symbol}`, category: "token" });
  }
  for (const hashtag of hashtags) {
    narratives.push({ key: `hashtag_${keyFor(hashtag)}`, displayName: `#${hashtag}`, category: "social" });
  }

  const metrics = post.public_metrics ?? {};
  const engagement = (metrics.like_count ?? 0) + (metrics.reply_count ?? 0) * 2 +
    (metrics.retweet_count ?? 0) * 2 + (metrics.quote_count ?? 0) * 2;
  return { post, cashtags, hashtags, tokenAddresses, narratives, engagement };
}

export function groupNarratives(posts: XPost[]) {
  const extracted = posts.map(extractPostSignals);
  const groups = new Map<string, {
    key: string;
    displayName: string;
    category: string;
    posts: ExtractedPost[];
  }>();
  for (const row of extracted) {
    for (const narrative of row.narratives) {
      const current = groups.get(narrative.key) ?? { ...narrative, posts: [] };
      current.posts.push(row);
      groups.set(narrative.key, current);
    }
  }
  const narratives = Array.from(groups.values())
    .map((group) => ({
      ...group,
      mentionCount: group.posts.length,
      uniqueAuthorCount: new Set(group.posts.map((row) => row.post.author_id)).size,
      engagementCount: group.posts.reduce((sum, row) => sum + row.engagement, 0),
      cashtags: unique(group.posts.flatMap((row) => row.cashtags)),
      tokenAddresses: unique(group.posts.flatMap((row) => row.tokenAddresses))
    }))
    .filter((group) => group.mentionCount >= 1)
    .sort((a, b) => (
      b.uniqueAuthorCount - a.uniqueAuthorCount ||
      b.mentionCount - a.mentionCount ||
      b.engagementCount - a.engagementCount
    ));
  return { extracted, narratives };
}

export function narrativeCountQuery(displayName: string, category: string) {
  const term = displayName.startsWith("$") || displayName.startsWith("#")
    ? displayName
    : `"${displayName.replaceAll("\"", "")}"`;
  return `${term} (solana OR memecoin OR "meme coin") lang:en -is:retweet`;
}
