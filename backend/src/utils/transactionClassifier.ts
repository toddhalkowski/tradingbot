import type { TokenBalanceDelta } from "./tokenBalanceDiff.js";
import type { WalletEventType } from "../integrations/quicknode/quickNodeTypes.js";

export function classifyWalletActivity(tokenDeltas: TokenBalanceDelta[], solChange: number): { eventType: WalletEventType; confidence: number; token?: TokenBalanceDelta } {
  const primaryIncrease = tokenDeltas.filter((item) => item.delta > 0).sort((a, b) => b.delta - a.delta)[0];
  const primaryDecrease = tokenDeltas.filter((item) => item.delta < 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];

  if (primaryIncrease && solChange < -0.000001) {
    return { eventType: "BUY", confidence: 82, token: primaryIncrease };
  }

  if (primaryDecrease && solChange > 0.000001) {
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
