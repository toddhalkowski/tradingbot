import type { BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import type { BuyRecommendation, SmartWalletConfirmation } from "./types.js";

export function calculatePaperPositionUsd(input: {
  buyScore: number;
  riskLevel: string;
  liquidityUsd?: number | null;
  smartWalletConfirmationLevel: string;
  minPositionUsd: number;
  basePositionUsd: number;
  maxPositionUsd: number;
}) {
  let size = input.basePositionUsd;
  if (input.buyScore >= 90) size = input.maxPositionUsd;
  else if (input.buyScore >= 80) size = 15;
  else if (input.buyScore >= 70) size = 10;
  else if (input.buyScore >= 60) size = 7.5;

  if (input.smartWalletConfirmationLevel === "strong") size *= 1.2;
  else if (input.smartWalletConfirmationLevel === "confirmed") size *= 1.1;

  if (input.riskLevel === "extreme") size *= 0.5;
  else if (input.riskLevel === "high") size *= 0.75;
  if ((input.liquidityUsd ?? 0) < 25_000) size *= 0.75;

  return Math.max(input.minPositionUsd, Math.min(input.maxPositionUsd, Math.round(size * 100) / 100));
}

export function calculateSuggestedPositionUsd(input: {
  recommendation: BuyRecommendation;
  buyScore: number;
  riskLevel: "medium" | "high" | "extreme";
  liquidityUsd?: number | null;
  smartWallet: SmartWalletConfirmation;
  config: BuyStrategyConfig;
}) {
  const { recommendation, buyScore, riskLevel, liquidityUsd, smartWallet, config } = input;
  if (recommendation !== "BUY_NOW") return null;

  let size = config.basePositionUsd;
  if (buyScore >= 95) size = 15;
  if (
    buyScore >= 95 &&
    smartWallet.confirmationLevel === "strong" &&
    (smartWallet.highestWalletScore ?? 0) >= 85
  ) {
    size = config.maxPositionUsd;
  }

  if (riskLevel === "extreme") size *= 0.5;
  if ((liquidityUsd ?? 0) < config.preferredLiquidityUsd) size *= 0.5;

  return Math.max(config.minPositionUsd, Math.min(config.maxPositionUsd, Math.round(size * 100) / 100));
}
