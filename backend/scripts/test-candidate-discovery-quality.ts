import assert from "node:assert/strict";
import {
  excludeRecentlyEvaluatedEvents,
  historicallyRepetitiveAndUnproductive,
  isV5DiscoveryProspect,
  isV8WarmupProspect,
  prioritizeRecoveryEvents,
  selectByLane,
  sourceCooldownEligible,
  sourcePriorityForStats
} from "../src/workers/tokenDiscoveryWorker.js";
import type { DexDiscoveryEvent } from "../src/integrations/dexScreener/dexScreenerTypes.js";
import { fixturePair } from "./test-buy-fixtures.js";

const v5Prospect = fixturePair({
  pairCreatedAt: new Date(Date.now() - 60 * 60_000),
  marketCap: 150_000,
  liquidityUsd: 25_000,
  volume5m: 7_500,
  buys5m: 18,
  sells5m: 8,
  priceChange5m: 7
});
assert.equal(isV5DiscoveryProspect(v5Prospect), true,
  "a controlled, active breakout prospect should receive V5 pool priority before final confirmation");
assert.equal(isV5DiscoveryProspect({ ...v5Prospect, priceChange5m: 85 }), false,
  "an extreme pump must not consume a V5 prospect slot");
assert.equal(isV5DiscoveryProspect({ ...v5Prospect, volume5m: 400 }), false,
  "a token below the controlled warm-up activity floor must not consume a V5 prospect slot");
assert.equal(isV5DiscoveryProspect({ ...v5Prospect, volume5m: 900 }), true,
  "V5 discovery should retain a plausible warm-up candidate before momentary entry-level volume arrives");
assert.equal(isV8WarmupProspect({ ...v5Prospect, marketCap: 25_000, liquidityUsd: 7_500, volume5m: 700 }), true,
  "V8 discovery should warm an active coin approaching the executable $40k floor");
assert.equal(isV8WarmupProspect({ ...v5Prospect, marketCap: 4_000, liquidityUsd: 3_000, volume5m: 0 }), false,
  "inactive microcaps must not consume V8 warm-up capacity");
assert.equal(isV8WarmupProspect({ ...v5Prospect, pairCreatedAt: new Date(Date.now() - 8 * 60_000),
  marketCap: 12_000, liquidityUsd: 3_000, volume5m: 600, buys5m: 7, sells5m: 2 }), true,
"a credible early launch approaching V8's band should be observed without becoming trade-eligible");

const inflatedHistoricalSource = sourcePriorityForStats({
  observed: 4_199,
  uniqueObserved: 13,
  fresh: 789,
  qualified: 1_971,
  uniqueQualified: 10,
  cooldownUntil: null
});
assert(inflatedHistoricalSource >= 0 && inflatedHistoricalSource <= 1,
  "source yield must remain a bounded probability-like score");
assert.equal(historicallyRepetitiveAndUnproductive({
  observed: 6_792,
  uniqueObserved: 35,
  fresh: 180,
  qualified: 0,
  uniqueQualified: 0,
  cooldownUntil: null
}), true, "a highly repetitive source with no qualified yield must enter the unproductive lifecycle");
assert.equal(historicallyRepetitiveAndUnproductive({
  observed: 10_591,
  uniqueObserved: 126,
  fresh: 3_774,
  qualified: 2_059,
  uniqueQualified: 48,
  cooldownUntil: null
}), false, "a repetitive source with meaningful qualified yield must remain available");
assert.equal(sourceCooldownEligible({ observed: 1_000, uniqueObserved: 100, fresh: 100,
  qualified: 300, uniqueQualified: 20, cooldownUntil: new Date() }), false,
"a historically productive source must not be cooled merely for refreshing known candidates");
assert.equal(sourceCooldownEligible({ observed: 1_000, uniqueObserved: 100, fresh: 20,
  qualified: 0, uniqueQualified: 0, cooldownUntil: null }), true,
"a historically unproductive source must remain eligible for exponential cooldown");

function event(index: number, source: string): DexDiscoveryEvent {
  return {
    chainId: "solana",
    tokenAddress: `token-${source}-${index}`,
    source,
    sources: [source],
    receivedAt: Date.now()
  };
}

const events = [
  ...Array.from({ length: 80 }, (_, index) => event(index, "boosted_latest")),
  ...Array.from({ length: 40 }, (_, index) => event(index, "search:pumpfun new launch")),
  ...Array.from({ length: 30 }, (_, index) => event(index, "x_narrative:token")),
  ...Array.from({ length: 40 }, (_, index) => event(index, "search:solana community"))
];
const selection = selectByLane(events, 100, 10);
const laneCounts = selection.selected.reduce<Record<string, number>>((counts, row) => {
  const lane = row.sources.some((source) => source.startsWith("x_narrative:")) ? "narrative" :
    row.sources.some((source) => source === "boosted_top" || source === "boosted_latest" || source === "profile_latest") ? "proven" :
      row.sources.some((source) => /pump|launch|new pair|moonshot|believe/i.test(source)) ? "launch" : "experimental";
  counts[lane] = (counts[lane] ?? 0) + 1;
  return counts;
}, {});

assert.equal(selection.selected.length, 100);
assert.equal(laneCounts.proven, 75);
assert.equal(laneCounts.launch, 10);
assert.equal(laneCounts.narrative, 10);
assert.equal(laneCounts.experimental, 5);

const evaluationRotation = excludeRecentlyEvaluatedEvents(events.slice(0, 3), new Set([
  events[0].tokenAddress.toLowerCase(), events[2].tokenAddress.toLowerCase()
]));
assert.deepEqual(evaluationRotation.map((row) => row.tokenAddress), [events[1].tokenAddress],
"recently evaluated addresses must rotate out before enrichment capacity is assigned");

const recoveryOrdering = prioritizeRecoveryEvents([
  event(1, "boosted_top"), event(2, "boosted_top"), event(3, "boosted_top")
], new Set(["token-boosted_top-1", "token-boosted_top-2"]));
assert.equal(recoveryOrdering[0].tokenAddress, "token-boosted_top-3",
  "an unseen address must receive enrichment before already-known addresses from the same productive lane");

const scarceProvenEvents = [
  ...Array.from({ length: 41 }, (_, index) => event(index, "profile_latest")),
  ...Array.from({ length: 22 }, (_, index) => event(index, "search:pumpfun new launch")),
  ...Array.from({ length: 15 }, (_, index) => event(index, "search:solana community"))
];
const scarceSelection = selectByLane(scarceProvenEvents, 150, 10);
const scarceLaunchCount = scarceSelection.selected.filter((row) =>
  row.sources.some((source) => /pump|launch|new pair|moonshot|believe/i.test(source))
).length;
assert(
  scarceLaunchCount / scarceSelection.selected.length <= 0.10,
  "launch discovery must not exceed 10% when proven supply is scarce"
);
assert.equal(scarceLaunchCount, 6);

console.log("Candidate discovery quality tests passed.", {
  inflatedHistoricalSource,
  laneCounts,
  scarceSelection: {
    total: scarceSelection.selected.length,
    launch: scarceLaunchCount,
    launchShare: scarceLaunchCount / scarceSelection.selected.length
  }
});
