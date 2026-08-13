import type { TokenBalanceDelta } from "./tokenBalanceDiff.js";
import type { WalletEventType } from "../integrations/quicknode/quickNodeTypes.js";

export function classifyWalletActivity(
  tokenDeltas: TokenBalanceDelta[],
  solChange: number,
  context: { logMessages?: string[] } = {}
): { eventType: WalletEventType; confidence: number; token?: TokenBalanceDelta } {
  const quoteMints = new Set([
    "So11111111111111111111111111111111111111112",
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"
  ]);
  const assets = tokenDeltas.filter((item) => !quoteMints.has(item.mint));
  const quotes = tokenDeltas.filter((item) => quoteMints.has(item.mint));
  const primaryIncrease = assets.filter((item) => item.delta > 0).sort((a, b) => b.delta - a.delta)[0];
  const primaryDecrease = assets.filter((item) => item.delta < 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  const quoteIncrease = quotes.some((item) => item.delta > 0);
  const quoteDecrease = quotes.some((item) => item.delta < 0);
  const logs = context.logMessages ?? [];
  const confirmedSwap = logs.some((log) => /instruction:\s*(swap|route)|swap event|ray_log/i.test(log));
  const administrativeFlow = logs.some((log) => /initializeMint|mintTo|burn|addLiquidity|removeLiquidity/i.test(log));

  if (primaryIncrease && quoteDecrease && !primaryDecrease) {
    return { eventType: "BUY", confidence: 92, token: primaryIncrease };
  }

  if (primaryDecrease && quoteIncrease && !primaryIncrease) {
    return { eventType: "SELL", confidence: 92, token: primaryDecrease };
  }

  if (primaryIncrease && solChange < -0.0005 && confirmedSwap && !administrativeFlow) {
    return { eventType: "BUY", confidence: 92, token: primaryIncrease };
  }

  if (primaryDecrease && solChange > 0.0005 && confirmedSwap && !administrativeFlow) {
    return { eventType: "SELL", confidence: 92, token: primaryDecrease };
  }

  if (primaryIncrease && solChange < -0.0005 && !administrativeFlow) {
    return { eventType: "BUY", confidence: 82, token: primaryIncrease };
  }

  if (primaryDecrease && solChange > 0.0005 && !administrativeFlow) {
    return { eventType: "SELL", confidence: 82, token: primaryDecrease };
  }

  if (primaryIncrease && primaryDecrease) {
    return { eventType: "SWAP", confidence: 68, token: primaryIncrease };
  }

  if (primaryIncrease) {
    return { eventType: "TOKEN_RECEIVE", confidence: 70, token: primaryIncrease };
  }

  if (primaryDecrease) {
    return { eventType: "TOKEN_SEND", confidence: 70, token: primaryDecrease };
  }

  if (solChange > 0.000001) {
    return { eventType: "SOL_RECEIVE", confidence: 65 };
  }

  if (solChange < -0.000001) {
    return { eventType: "SOL_SEND", confidence: 65 };
  }

  return { eventType: "UNKNOWN", confidence: 25 };
}
