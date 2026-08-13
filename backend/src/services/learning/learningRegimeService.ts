export function classifyLearningRegime(input: {
  solRegime?: string | null;
  memeMarketRegime?: string | null;
  pairAgeMinutes?: number | null;
  priceChange5m?: number | null;
  volumeAcceleration?: number | null;
  buyPressure?: number | null;
  liquidityChangePercent?: number | null;
}) {
  const sol = input.solRegime === "RISK_ON" ? "SOL_RISK_ON"
    : input.solRegime === "RISK_OFF" ? "SOL_RISK_OFF" : "SOL_NEUTRAL";
  const meme = input.memeMarketRegime === "RISK_ON" ? "MEME_EXPANSION"
    : input.memeMarketRegime === "RISK_OFF" ? "MEME_CONTRACTION" : "MEME_MIXED";
  const age = input.pairAgeMinutes !== null && input.pairAgeMinutes !== undefined && input.pairAgeMinutes <= 360
    ? "FRESH_LAUNCH" : "ESTABLISHED_PAIR";
  const token = (input.liquidityChangePercent ?? 0) <= -8 ? "LIQUIDITY_DETERIORATION"
    : (input.priceChange5m ?? 0) >= 5 && (input.volumeAcceleration ?? 0) >= 1 && (input.buyPressure ?? 0) >= 0.58
      ? "BREAKOUT_ACCELERATION"
      : (input.priceChange5m ?? 0) < 0 || (input.buyPressure ?? 1) < 0.48
        ? "EXHAUSTION_DISTRIBUTION" : "TOKEN_NEUTRAL";
  return { schemaVersion: "learning-regime-v2", sol, meme, age, token, key: [sol, meme, age, token].join(":") };
}
