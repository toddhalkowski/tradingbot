import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { logger } from "../../utils/logger.js";
import { tokenEnrichmentService } from "../tokenEnrichmentService.js";
import { walletCohortStateService } from "../walletCohortState.js";
import { paperSellPlanService } from "./paperSellPlanService.js";
import type { PaperSellDecision } from "./paperSellExecutionService.js";
import { paperSellExecutionService } from "./paperSellExecutionService.js";
import { percentChange, unrealizedPnl } from "./paperPnlService.js";
import { assertPaperTradingOnly } from "./paperTradingGuard.js";

function minutesSince(value: string | null) {
  if (!value) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
}

export async function evaluatePaperSellDecision(position: Awaited<ReturnType<typeof paperPositionRepository.findPaperTradingById>>, pair: NormalizedDexPair): Promise<PaperSellDecision> {
  if (!position || !pair.priceUsd) {
    return { shouldSell: false, sellPercent: 0, sellReason: "NO_DATA", urgency: "low", explanation: "No valid paper position or market price." };
  }
  const config = getPaperTradingConfig();
  const plan = await paperSellPlanService.get(position.id);
  const currentReturnPct = percentChange(pair.priceUsd, position.averageEntryPriceUsd);
  const liquidityDropPct =
    position.entryLiquidityUsd && pair.liquidityUsd
      ? Math.max(0, ((position.entryLiquidityUsd - pair.liquidityUsd) / position.entryLiquidityUsd) * 100)
      : 0;
  const holdMinutes = minutesSince(position.openedAt);

  if (config.smartWalletExitEnabled) {
    const cohort = await walletCohortStateService.getForToken(position.tokenAddress, 15);
    if (cohort.sellClusterCount15m >= 2) {
      return {
        shouldSell: true,
        sellPercent: 100,
        sellReason: "SMART_WALLET_DUMP",
        urgency: "high",
        explanation: `${cohort.sellClusterCount15m} tracked wallets sold this token within 15 minutes.`,
        triggerData: { trackedWalletSells15m: cohort.sellClusterCount15m }
      };
    }
  }

  if (config.liquidityExitEnabled && liquidityDropPct >= 40) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "LIQUIDITY_COLLAPSE",
      urgency: "emergency",
      explanation: `Liquidity dropped ${liquidityDropPct.toFixed(1)}% from paper entry.`,
      triggerData: { liquidityDropPct }
    };
  }
  const volumeDropPct = position.entryVolume1h && pair.volume1h >= 0
    ? Math.max(0, ((position.entryVolume1h - pair.volume1h) / position.entryVolume1h) * 100)
    : 0;
  if (config.volumeExitEnabled && volumeDropPct >= 80 && currentReturnPct < 0) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "VOLUME_DIED",
      urgency: "high",
      explanation: `One-hour volume dropped ${volumeDropPct.toFixed(1)}% from paper entry while the position was losing.`,
      triggerData: { volumeDropPct, currentReturnPct }
    };
  }
  if (currentReturnPct <= (plan?.emergencyStopPercent ?? config.emergencyStopPercent)) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "EMERGENCY_EXIT",
      urgency: "emergency",
      explanation: `Emergency paper stop reached at ${currentReturnPct.toFixed(1)}%.`,
      triggerData: { currentReturnPct }
    };
  }
  if (currentReturnPct <= (plan?.stopLossPercent ?? config.stopLossPercent)) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "STOP_LOSS",
      urgency: "high",
      explanation: `Paper stop loss reached at ${currentReturnPct.toFixed(1)}%.`,
      triggerData: { currentReturnPct }
    };
  }
  if (!(plan?.takeProfit1Hit ?? false) && currentReturnPct >= ((plan?.takeProfit1Multiple ?? config.tp1Multiple) - 1) * 100) {
    return {
      shouldSell: true,
      sellPercent: plan?.takeProfit1SellPercent ?? config.tp1SellPercent,
      sellReason: "TAKE_PROFIT_1",
      urgency: "medium",
      explanation: "Paper TP1 reached. Simulating first partial profit take.",
      triggerData: { currentReturnPct }
    };
  }
  if (!(plan?.takeProfit2Hit ?? false) && currentReturnPct >= ((plan?.takeProfit2Multiple ?? config.tp2Multiple) - 1) * 100) {
    return {
      shouldSell: true,
      sellPercent: plan?.takeProfit2SellPercent ?? config.tp2SellPercent,
      sellReason: "TAKE_PROFIT_2",
      urgency: "medium",
      explanation: "Paper TP2 reached. Simulating second partial profit take.",
      triggerData: { currentReturnPct }
    };
  }
  if (!(plan?.takeProfit3Hit ?? false) && currentReturnPct >= ((plan?.takeProfit3Multiple ?? config.tp3Multiple) - 1) * 100) {
    const moonbag = (plan?.moonbagEnabled ?? config.moonbagEnabled) ? (plan?.moonbagPercent ?? config.moonbagPercent) : 0;
    return {
      shouldSell: true,
      sellPercent: Math.max(0, 100 - moonbag),
      sellReason: "TAKE_PROFIT_3",
      urgency: "medium",
      explanation: "Paper TP3 reached. Simulating final ladder sell while preserving configured moonbag.",
      triggerData: { currentReturnPct, moonbag }
    };
  }
  const maxGain = position.maxGainPercent;
  if (maxGain >= config.trailingStopActivationPercent && currentReturnPct <= maxGain - config.trailingStopDistancePercent) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "TRAILING_STOP",
      urgency: "high",
      explanation: `Paper trailing stop fired after max gain of ${maxGain.toFixed(1)}%.`,
      triggerData: { currentReturnPct, maxGain }
    };
  }
  if (config.timeExitEnabled && holdMinutes >= (plan?.maxHoldMinutes ?? config.maxHoldMinutes) && currentReturnPct < 100) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "TIME_EXIT",
      urgency: "medium",
      explanation: "Paper max hold time reached without TP1.",
      triggerData: { holdMinutes, currentReturnPct }
    };
  }
  return {
    shouldSell: false,
    sellPercent: 0,
    sellReason: "HOLD",
    urgency: "low",
    explanation: "No paper sell trigger fired.",
    triggerData: { currentReturnPct, holdMinutes, liquidityDropPct }
  };
}

export const paperPositionMonitorService = {
  async checkPosition(positionId: string) {
    assertPaperTradingOnly();
    const position = await paperPositionRepository.findPaperTradingById(positionId);
    if (!position) throw new Error("Paper position not found.");
    const pair = await tokenEnrichmentService.enrichToken(position.chainId, position.tokenAddress);
    if (!pair || !pair.priceUsd) throw new Error("No fresh DEX Screener price for paper position.");
    const pnl = unrealizedPnl({
      remainingTokenAmount: position.remainingTokenAmount,
      currentPriceUsd: pair.priceUsd,
      averageEntryPriceUsd: position.averageEntryPriceUsd
    });
    const maxPriceUsd = Math.max(position.maxPriceUsd ?? position.entryPriceUsd, pair.priceUsd);
    const minPriceUsd = Math.min(position.minPriceUsd ?? position.entryPriceUsd, pair.priceUsd);
    const maxGainPercent = percentChange(maxPriceUsd, position.averageEntryPriceUsd);
    const maxDrawdownPercent = Math.min(0, percentChange(minPriceUsd, position.averageEntryPriceUsd));
    const updated = await paperPositionRepository.updatePaperTradingSnapshot({
      id: position.id,
      currentPriceUsd: pair.priceUsd,
      currentMarketCap: pair.marketCap ?? pair.fdv,
      currentLiquidityUsd: pair.liquidityUsd,
      currentVolume1h: pair.volume1h,
      unrealizedPnlUsd: pnl.pnlUsd,
      unrealizedPnlPercent: pnl.pnlPercent,
      maxPriceUsd,
      minPriceUsd,
      maxGainPercent,
      maxDrawdownPercent
    });
    const decision = await evaluatePaperSellDecision(updated ?? position, pair);
    logger.info("[PAPER_POSITION_CHECKED]", { positionId, tokenAddress: position.tokenAddress, decision: decision.sellReason });
    if (decision.shouldSell) {
      logger.info("[PAPER_SELL_TRIGGERED]", { positionId, reason: decision.sellReason, sellPercent: decision.sellPercent });
      return paperSellExecutionService.executeSell({ positionId, pair, decision });
    }
    return { status: "checked", position: updated, decision };
  },

  async checkOpenPositions(limit = 50) {
    const positions = await paperPositionRepository.listPaperTrading({ status: "open", limit });
    const results = [];
    for (const position of positions) {
      try {
        results.push(await this.checkPosition(position.id));
      } catch (error) {
        logger.warn("[PAPER_POSITION_ERROR]", {
          positionId: position.id,
          error: error instanceof Error ? error.message : "Unknown paper monitor error"
        });
        results.push({ status: "error", positionId: position.id, error: error instanceof Error ? error.message : "Unknown error" });
      }
    }
    return results;
  }
};
