import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import type { GlobalMarketContext, GlobalRegime } from "./globalMarketRegimeService.js";

export type MarketObservation = {
  observedAt: number;
  priceUsd: number | null;
  liquidityUsd: number;
  volume5m: number;
  buys5m: number;
  sells5m: number;
  priceChange5m: number;
};

export type MarketRegime =
  | "WARMING_UP"
  | "BREAKOUT"
  | "HEALTHY_TREND"
  | "STABILIZING"
  | "NEUTRAL"
  | "WEAKENING"
  | "DISTRIBUTION"
  | "LIQUIDITY_COLLAPSE";

export type MarketIntelligence = {
  regime: MarketRegime;
  sampleCount: number;
  priceTrendPercent: number | null;
  volumeAcceleration: number | null;
  volumeRetentionRatio: number | null;
  buyPressureChange: number | null;
  positiveBuyPressureObservations: number;
  breakoutPersistenceObservations: number;
  recentWindowSampleCount?: number;
  recentBreakoutObservations?: number;
  recentPositiveBuyPressureObservations?: number;
  recentLiquidityChangePercent?: number | null;
  recentVolumeRetentionRatio?: number | null;
  recentPriceChangePercent?: number | null;
  distanceFromRecentHighPercent?: number | null;
  recentObservations?: MarketObservation[];
  recentObservationSpanMinutes?: number | null;
  confirmationObservationCount?: number;
  confirmationSpanMinutes?: number | null;
  latestObservationAgeSeconds?: number | null;
  confirmationWindowMinutes?: number;
  fullWindowMaxLiquidityDrawdownPercent?: number | null;
  fullWindowWorstPriceChange5m?: number | null;
  fullWindowPriceRangePercent?: number | null;
  fullWindowRecoveryFromLowPercent?: number | null;
  lastCrashObservedAt?: number | null;
  minutesSinceLastCrash?: number | null;
  crashRecoveryCooldownActive?: boolean;
  priceAcceleration: number | null;
  liquidityChangePercent: number | null;
  buyPressure: number;
  impliedAverageTradeUsd: number;
  flowQuality: "healthy" | "mixed" | "suspicious";
  marketBreadth: "risk_on" | "mixed" | "risk_off" | "unknown";
  solRegime: GlobalRegime;
  solPriceChange5m: number | null;
  solPriceChange1h: number | null;
  memeMarketRegime: "RISK_ON" | "MIXED" | "RISK_OFF" | "UNKNOWN";
  actualUniqueParticipants5m: number | null;
  trackedUniqueBuyers15m: number;
  trackedUniqueSellers15m: number;
  holderChange: number | null;
  holderFlow: "GROWING" | "STABLE" | "SHRINKING" | "UNKNOWN";
  confidencePercent: number;
  scoreAdjustment: number;
  recognizedDynamicSetup: boolean;
};

const historyByToken = new Map<string, MarketObservation[]>();
const latestByToken = new Map<string, MarketObservation>();
const intelligenceByToken = new Map<string, MarketIntelligence>();
const persistedRegimeByToken = new Map<string, {
  solRegime: GlobalRegime;
  memeMarketRegime: MarketIntelligence["memeMarketRegime"];
}>();
const MAX_HISTORY_AGE_MS = 45 * 60_000;
// Strategy workers can evaluate the same token more than once inside a discovery
// pass. Those evaluations are useful for refreshing the current quote, but they
// are not independent confirmation evidence. Keep one observation per two-minute
// window; persisted snapshots have the stricter three-minute dedupe as a second
// line of defence.
const MIN_OBSERVATION_SPACING_MS = 2 * 60_000;

export function hydrateMarketIntelligenceHistory(tokenAddress: string, persisted: Array<{
  observedAt: Date;
  priceUsd: { toString(): string } | number | null;
  liquidityUsd: { toString(): string } | number | null;
  volume5m: { toString(): string } | number;
  buys5m: number;
  sells5m: number;
  solRegime?: string;
  memeMarketRegime?: string;
  snapshotJson?: Record<string, unknown>;
}>) {
  const key = tokenAddress.toLowerCase();
  const current = historyByToken.get(key) ?? [];
  const byTime = new Map<number, MarketObservation>();
  for (const row of persisted) {
    const snapshot = row.snapshotJson ?? {};
    byTime.set(row.observedAt.getTime(), {
      observedAt: row.observedAt.getTime(),
      priceUsd: row.priceUsd === null ? null : Number(row.priceUsd.toString()),
      liquidityUsd: row.liquidityUsd === null ? 0 : Number(row.liquidityUsd.toString()),
      volume5m: Number(row.volume5m.toString()),
      buys5m: row.buys5m,
      sells5m: row.sells5m,
      priceChange5m: Number(snapshot.priceChange5m ?? 0)
    });
  }
  for (const row of current) byTime.set(row.observedAt, row);
  const cutoff = Date.now() - MAX_HISTORY_AGE_MS;
  historyByToken.set(key, [...byTime.values()]
    .filter((row) => row.observedAt >= cutoff)
    .sort((a, b) => a.observedAt - b.observedAt)
    .slice(-20));
  const latestPersisted = persisted.at(-1);
  if (latestPersisted) {
    const solRegime = latestPersisted.solRegime;
    const memeMarketRegime = latestPersisted.memeMarketRegime;
    persistedRegimeByToken.set(key, {
      solRegime: ["RISK_ON", "MIXED", "RISK_OFF", "UNKNOWN"].includes(String(solRegime))
        ? solRegime as GlobalRegime
        : "UNKNOWN",
      memeMarketRegime: ["RISK_ON", "MIXED", "RISK_OFF", "UNKNOWN"].includes(String(memeMarketRegime))
        ? memeMarketRegime as MarketIntelligence["memeMarketRegime"]
        : "UNKNOWN"
    });
  }
}

function percentChange(from: number | null, to: number | null) {
  if (!from || to === null) return null;
  return ((to - from) / from) * 100;
}

function pressure(observation: MarketObservation) {
  return observation.buys5m / Math.max(observation.buys5m + observation.sells5m, 1);
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function currentBreadth(now: number): MarketIntelligence["marketBreadth"] {
  const active = [...latestByToken.values()].filter((item) => now - item.observedAt <= 10 * 60_000);
  if (active.length < 8) return "unknown";
  const advancing = active.filter((item) => item.priceChange5m > 1).length / active.length;
  const falling = active.filter((item) => item.priceChange5m < -3).length / active.length;
  if (advancing >= 0.6 && falling < 0.25) return "risk_on";
  if (falling >= 0.5) return "risk_off";
  return "mixed";
}

export function observeMarketIntelligence(
  pair: NormalizedDexPair,
  now = Date.now(),
  globalContext?: GlobalMarketContext
): MarketIntelligence {
  const key = pair.tokenAddress.toLowerCase();
  const observation: MarketObservation = {
    observedAt: now,
    priceUsd: pair.priceUsd,
    liquidityUsd: pair.liquidityUsd ?? 0,
    volume5m: pair.volume5m,
    buys5m: pair.buys5m,
    sells5m: pair.sells5m,
    priceChange5m: pair.priceChange5m
  };
  const previousHistory = (historyByToken.get(key) ?? []).filter((item) => now - item.observedAt <= MAX_HISTORY_AGE_MS);
  const last = previousHistory.at(-1);
  const history = !last || now - last.observedAt >= MIN_OBSERVATION_SPACING_MS
    ? [...previousHistory, observation].slice(-20)
    // Refresh the values inside the current observation window without moving
    // its opening timestamp forward. Moving the timestamp on every 90-second
    // evaluation would prevent a busy token from ever accumulating a second
    // independent window.
    : [...previousHistory.slice(0, -1), { ...observation, observedAt: last.observedAt }];
  historyByToken.set(key, history);
  latestByToken.set(key, observation);

  const oldest = history[0] ?? observation;
  const prior = history.length >= 2 ? history[history.length - 2] : null;
  const priceTrendPercent = percentChange(oldest.priceUsd, observation.priceUsd);
  const volumeAcceleration = prior && prior.volume5m > 0 ? observation.volume5m / prior.volume5m : null;
  const peakRecentVolume = Math.max(...history.map((item) => item.volume5m), 0);
  const volumeRetentionRatio = peakRecentVolume > 0 ? observation.volume5m / peakRecentVolume : null;
  const buyPressure = pressure(observation);
  const buyPressureChange = prior ? buyPressure - pressure(prior) : null;
  const positiveBuyPressureObservations = history.filter((item) => pressure(item) >= 0.55).length;
  const breakoutPersistenceObservations = history.filter((item) =>
    item.priceChange5m >= 2 &&
    pressure(item) >= 0.55 &&
    item.volume5m >= Math.max(1_000, peakRecentVolume * 0.45)
  ).length;
  const recentWindow = history.slice(-4);
  const confirmationWindowDurationMinutes = 20;
  const confirmationWindow = history.filter((item) => now - item.observedAt <= confirmationWindowDurationMinutes * 60_000);
  const confirmationSpanMinutes = confirmationWindow.length >= 2
    ? (confirmationWindow.at(-1)!.observedAt - confirmationWindow[0].observedAt) / 60_000
    : null;
  const recentObservationSpanMinutes = recentWindow.length >= 2
    ? (recentWindow.at(-1)!.observedAt - recentWindow[0].observedAt) / 60_000
    : null;
  const latestObservationAgeSeconds = Math.max(0, (now - observation.observedAt) / 1_000);
  const recentPeakVolume = Math.max(...recentWindow.map((item) => item.volume5m), 0);
  const recentBreakoutObservations = recentWindow.filter((item) =>
    item.priceChange5m >= 2 &&
    pressure(item) >= 0.55 &&
    item.volume5m >= Math.max(1_000, recentPeakVolume * 0.55)
  ).length;
  const recentPositiveBuyPressureObservations = recentWindow.filter((item) => pressure(item) >= 0.55).length;
  const recentLiquidityChangePercent = recentWindow.length >= 2
    ? percentChange(recentWindow[0].liquidityUsd, observation.liquidityUsd)
    : null;
  const recentVolumeRetentionRatio = recentPeakVolume > 0 ? observation.volume5m / recentPeakVolume : null;
  const recentPriceChangePercent = recentWindow.length >= 2
    ? percentChange(recentWindow[0].priceUsd, observation.priceUsd)
    : null;
  const recentHighPrice = Math.max(...recentWindow.flatMap((item) => item.priceUsd && item.priceUsd > 0 ? [item.priceUsd] : []), 0);
  const distanceFromRecentHighPercent = recentHighPrice > 0 && observation.priceUsd
    ? (observation.priceUsd - recentHighPrice) / recentHighPrice * 100
    : null;
  let runningLiquidityPeak = 0;
  let fullWindowMaxLiquidityDrawdownPercent: number | null = null;
  for (const item of confirmationWindow) {
    if (item.liquidityUsd <= 0) continue;
    runningLiquidityPeak = Math.max(runningLiquidityPeak, item.liquidityUsd);
    if (runningLiquidityPeak > 0) {
      const drawdown = (item.liquidityUsd - runningLiquidityPeak) / runningLiquidityPeak * 100;
      fullWindowMaxLiquidityDrawdownPercent = fullWindowMaxLiquidityDrawdownPercent === null
        ? drawdown : Math.min(fullWindowMaxLiquidityDrawdownPercent, drawdown);
    }
  }
  const confirmationPrices = confirmationWindow.flatMap((item) => item.priceUsd && item.priceUsd > 0 ? [item.priceUsd] : []);
  const confirmationLowPrice = confirmationPrices.length ? Math.min(...confirmationPrices) : null;
  const confirmationHighPrice = confirmationPrices.length ? Math.max(...confirmationPrices) : null;
  const fullWindowPriceRangePercent = confirmationLowPrice && confirmationHighPrice
    ? (confirmationHighPrice - confirmationLowPrice) / confirmationLowPrice * 100 : null;
  const fullWindowRecoveryFromLowPercent = confirmationLowPrice && observation.priceUsd
    ? (observation.priceUsd - confirmationLowPrice) / confirmationLowPrice * 100 : null;
  const fullWindowWorstPriceChange5m = confirmationWindow.length
    ? Math.min(...confirmationWindow.map((item) => item.priceChange5m)) : null;
  const lastCrashObservedAt = [...history].reverse().find((item) => item.priceChange5m < -12)?.observedAt ?? null;
  const minutesSinceLastCrash = lastCrashObservedAt === null ? null : Math.max(0, (now - lastCrashObservedAt) / 60_000);
  const crashRecoveryCooldownActive = minutesSinceLastCrash !== null && minutesSinceLastCrash < 20;
  const earlier = history.length >= 3 ? history[history.length - 3] : null;
  const priorPriceVelocity = earlier && prior ? percentChange(earlier.priceUsd, prior.priceUsd) : null;
  const currentPriceVelocity = prior ? percentChange(prior.priceUsd, observation.priceUsd) : null;
  const priceAcceleration = priorPriceVelocity === null || currentPriceVelocity === null
    ? null
    : currentPriceVelocity - priorPriceVelocity;
  const liquidityChangePercent = percentChange(oldest.liquidityUsd, observation.liquidityUsd);
  const totalTransactions = observation.buys5m + observation.sells5m;
  const impliedAverageTradeUsd = observation.volume5m / Math.max(totalTransactions, 1);

  const suspiciousOneSidedFlow =
    totalTransactions >= 10 &&
    (buyPressure > 0.93 || buyPressure < 0.07) &&
    impliedAverageTradeUsd < 40;
  const flowQuality = suspiciousOneSidedFlow
    ? "suspicious"
    : totalTransactions >= 10 && buyPressure >= 0.55 && impliedAverageTradeUsd >= 35
      ? "healthy"
      : "mixed";

  let regime: MarketRegime = "WARMING_UP";
  if ((liquidityChangePercent ?? 0) <= -18) regime = "LIQUIDITY_COLLAPSE";
  else if (history.length >= 2 && buyPressure < 0.38 && (buyPressureChange ?? 0) < -0.08) regime = "DISTRIBUTION";
  else if (history.length >= 2 && (priceTrendPercent ?? 0) < -4 && (volumeAcceleration ?? 1) < 0.85) regime = "WEAKENING";
  else if (
    history.length >= 2 &&
    (priceTrendPercent ?? 0) >= 2 &&
    (volumeAcceleration ?? 0) >= 1.08 &&
    buyPressure >= 0.58 &&
    flowQuality !== "suspicious"
  ) regime = "BREAKOUT";
  else if (
    history.length >= 2 &&
    (priceTrendPercent ?? 0) > 0 &&
    buyPressure >= 0.54 &&
    (buyPressureChange ?? 0) >= -0.05 &&
    (liquidityChangePercent ?? 0) > -8
  ) regime = "HEALTHY_TREND";
  else if (
    history.length >= 2 &&
    pair.priceChange5m >= -5 &&
    (priceTrendPercent ?? 0) >= 0 &&
    (buyPressureChange ?? 0) > 0.04
  ) regime = "STABILIZING";
  else if (history.length >= 2) regime = "NEUTRAL";

  const breadth = currentBreadth(now);
  const persistedRegime = persistedRegimeByToken.get(key);
  const derivedMemeMarketRegime = breadth === "risk_on"
    ? "RISK_ON"
    : breadth === "risk_off"
      ? "RISK_OFF"
      : breadth === "mixed"
        ? "MIXED"
        : "UNKNOWN";
  const memeMarketRegime = derivedMemeMarketRegime === "UNKNOWN"
    ? persistedRegime?.memeMarketRegime ?? "UNKNOWN"
    : derivedMemeMarketRegime;
  const solRegime = globalContext?.solRegime && globalContext.solRegime !== "UNKNOWN"
    ? globalContext.solRegime
    : persistedRegime?.solRegime ?? "UNKNOWN";
  let scoreAdjustment = 0;
  if (regime === "BREAKOUT") scoreAdjustment += 14;
  if (regime === "HEALTHY_TREND") scoreAdjustment += 10;
  if (regime === "STABILIZING") scoreAdjustment += 7;
  if (regime === "WEAKENING") scoreAdjustment -= 10;
  if (regime === "DISTRIBUTION") scoreAdjustment -= 18;
  if (regime === "LIQUIDITY_COLLAPSE") scoreAdjustment -= 30;
  if (flowQuality === "healthy") scoreAdjustment += 3;
  if (flowQuality === "suspicious") scoreAdjustment -= 12;
  if (breadth === "risk_on") scoreAdjustment += 3;
  if (breadth === "risk_off") scoreAdjustment -= 7;
  if (solRegime === "RISK_ON") scoreAdjustment += 2;
  if (solRegime === "RISK_OFF") scoreAdjustment -= 5;

  const confidencePercent = Math.round(clamp(
    45 +
    Math.min(history.length, 5) * 5 +
    scoreAdjustment * 1.2 +
    (flowQuality === "healthy" ? 5 : flowQuality === "suspicious" ? -12 : 0),
    15,
    88
  ));

  const result: MarketIntelligence = {
    regime,
    sampleCount: history.length,
    priceTrendPercent,
    volumeAcceleration,
    volumeRetentionRatio,
    buyPressureChange,
    positiveBuyPressureObservations,
    breakoutPersistenceObservations,
    recentWindowSampleCount: recentWindow.length,
    recentBreakoutObservations,
    recentPositiveBuyPressureObservations,
    recentLiquidityChangePercent,
    recentVolumeRetentionRatio,
    recentPriceChangePercent,
    distanceFromRecentHighPercent,
    recentObservations: recentWindow.map((item) => ({ ...item })),
    recentObservationSpanMinutes,
    latestObservationAgeSeconds,
    confirmationObservationCount: confirmationWindow.length,
    confirmationSpanMinutes,
    confirmationWindowMinutes: confirmationWindowDurationMinutes,
    fullWindowMaxLiquidityDrawdownPercent,
    fullWindowWorstPriceChange5m,
    fullWindowPriceRangePercent,
    fullWindowRecoveryFromLowPercent,
    lastCrashObservedAt,
    minutesSinceLastCrash,
    crashRecoveryCooldownActive,
    priceAcceleration,
    liquidityChangePercent,
    buyPressure,
    impliedAverageTradeUsd,
    flowQuality,
    marketBreadth: breadth,
    solRegime,
    solPriceChange5m: globalContext?.solPriceChange5m ?? null,
    solPriceChange1h: globalContext?.solPriceChange1h ?? null,
    memeMarketRegime,
    actualUniqueParticipants5m: null,
    trackedUniqueBuyers15m: 0,
    trackedUniqueSellers15m: 0,
    holderChange: null,
    holderFlow: "UNKNOWN",
    confidencePercent,
    scoreAdjustment,
    recognizedDynamicSetup: ["BREAKOUT", "HEALTHY_TREND", "STABILIZING"].includes(regime)
  };
  intelligenceByToken.set(key, result);
  return result;
}

export function getLatestMarketIntelligence(tokenAddress: string) {
  return intelligenceByToken.get(tokenAddress.toLowerCase()) ?? null;
}

export function resetMarketIntelligence() {
  historyByToken.clear();
  latestByToken.clear();
  intelligenceByToken.clear();
  persistedRegimeByToken.clear();
}
