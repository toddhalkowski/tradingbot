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
import { adaptiveExitShadowService, evaluateShadowExits } from "./adaptiveExitShadowService.js";
import { strategyRuntimeConfigService } from "../learning/strategyRuntimeConfigService.js";
import { V5_COMBINED_EXIT_STRATEGY } from "../learning/v5StrategyConstants.js";
import { adjustedRemainingSellPercent } from "./v7AdaptiveExitPlanService.js";

function minutesSince(value: string | null) {
  if (!value) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
}

export function evaluatePostTp1Protection(input: {
  tp1Hit: boolean;
  currentReturnPct: number;
  maxGainPercent: number;
  tp1TriggerPercent: number;
  protectiveFloorPercent?: number;
  trailingDistancePercent?: number;
}): PaperSellDecision | null {
  if (!input.tp1Hit) return null;
  const protectiveFloorPercent = input.protectiveFloorPercent ?? -4;
  if (input.currentReturnPct <= protectiveFloorPercent) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "POST_TP1_BREAKEVEN_PROTECTION",
      urgency: "high",
      explanation: `TP1 was already secured; the remaining position reached the ${protectiveFloorPercent}% cost-buffer floor at ${input.currentReturnPct.toFixed(1)}%.`,
      triggerData: { currentReturnPct: input.currentReturnPct, maxGain: input.maxGainPercent, tp1Protected: true }
    };
  }
  const trailingDistancePercent = input.trailingDistancePercent ?? 10;
  if (
    input.maxGainPercent >= input.tp1TriggerPercent &&
    input.currentReturnPct <= input.maxGainPercent - trailingDistancePercent
  ) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "POST_TP1_TRAILING_STOP",
      urgency: "high",
      explanation: `TP1 was secured and the remaining position retraced ${trailingDistancePercent}% from its ${input.maxGainPercent.toFixed(1)}% peak.`,
      triggerData: {
        currentReturnPct: input.currentReturnPct,
        maxGain: input.maxGainPercent,
        trailingDistancePercent,
        tp1Protected: true
      }
    };
  }
  return null;
}

export function classifyV5AdaptiveExit(input: {
  liquidityDropPct: number;
  currentLiquidityUsd: number | null;
  initialPositionSizeUsd: number;
  strategyLane?: string | null;
}) {
  const v8 = input.strategyLane === "V8";
  const liquidityCollapse = input.liquidityDropPct >= (v8 ? 10 : 40) ||
    (input.currentLiquidityUsd ?? 0) < Math.max(v8 ? 4_000 : 10_000, input.initialPositionSizeUsd * (v8 ? 800 : 1_000));
  return liquidityCollapse
    ? "LIQUIDITY_COLLAPSE" as const
    : v8
      ? "V8_ADAPTIVE_EXIT" as const
      : "V5_ADAPTIVE_EXIT" as const;
}

export async function evaluatePaperSellDecision(position: Awaited<ReturnType<typeof paperPositionRepository.findPaperTradingById>>, pair: NormalizedDexPair): Promise<PaperSellDecision> {
  if (!position || !pair.priceUsd) {
    return { shouldSell: false, sellPercent: 0, sellReason: "NO_DATA", urgency: "low", explanation: "No valid paper position or market price." };
  }
  const config = (await strategyRuntimeConfigService.resolve()).paperTrading;
  const plan = await paperSellPlanService.get(position.id);
  const currentReturnPct = percentChange(pair.priceUsd, position.averageEntryPriceUsd);
  const liquidityDropPct =
    position.entryLiquidityUsd && pair.liquidityUsd
      ? Math.max(0, ((position.entryLiquidityUsd - pair.liquidityUsd) / position.entryLiquidityUsd) * 100)
      : 0;
  const holdMinutes = minutesSince(position.openedAt);

  if (position.strategyLane === "V8" && liquidityDropPct >= 10) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "LIQUIDITY_COLLAPSE",
      urgency: "emergency",
      explanation: `V8 low-cap protection detected a ${liquidityDropPct.toFixed(1)}% liquidity decline from entry.`,
      triggerData: { liquidityDropPct, strategyLane: "V8", thresholdPercent: 10 }
    };
  }

  if (position.strategyLane === "V5" || position.strategyLane === "V8") {
    const cohort = await walletCohortStateService.getForToken(position.tokenAddress, 15);
    const v5 = evaluateShadowExits(position, pair, cohort, {
      failedBreakoutExitPercent: plan?.failedBreakoutExitPercent ?? undefined,
      liquidityDeteriorationExitPercent: plan?.liquidityDeteriorationExitPercent ?? undefined,
      tp1TriggerPercent: ((plan?.takeProfit1Multiple ?? config.tp1Multiple) - 1) * 100,
      postTp1TrailingDistancePercent: plan?.trailingStopDistancePercent ?? config.trailingStopDistancePercent,
      postTp1FloorPercent: plan?.postTp1FloorPercent ?? undefined
    }).strategies.find(
      (strategy) => strategy.name === V5_COMBINED_EXIT_STRATEGY
    );
    if (v5?.decision === "SELL_FULL") {
      const sellReason = classifyV5AdaptiveExit({
        liquidityDropPct,
        currentLiquidityUsd: pair.liquidityUsd,
        initialPositionSizeUsd: position.initialPositionSizeUsd ?? 5,
        strategyLane: position.strategyLane
      });
      const liquidityCollapse = sellReason === "LIQUIDITY_COLLAPSE";
      return {
        shouldSell: true,
        sellPercent: 100,
        sellReason,
        urgency: liquidityCollapse ? "emergency" : "high",
        explanation: v5.reason,
        triggerData: { currentReturnPct, strategy: V5_COMBINED_EXIT_STRATEGY, liquidityDropPct }
      };
    }
  }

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
  const deteriorationSignals = [
    pair.priceChange5m <= -4,
    pair.sells5m >= Math.max(5, pair.buys5m * 1.2),
    liquidityDropPct >= 10,
    volumeDropPct >= 50
  ].filter(Boolean).length;
  if (currentReturnPct <= -8 && deteriorationSignals >= 2) {
    return {
      shouldSell: true,
      sellPercent: 100,
      sellReason: "SOFT_DETERIORATION",
      urgency: "high",
      explanation: `Loss reached ${currentReturnPct.toFixed(1)}% while ${deteriorationSignals} independent market-deterioration signals were active.`,
      triggerData: {
        currentReturnPct,
        deteriorationSignals,
        priceChange5m: pair.priceChange5m,
        buys5m: pair.buys5m,
        sells5m: pair.sells5m,
        liquidityDropPct,
        volumeDropPct
      }
    };
  }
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
      sellPercent: adjustedRemainingSellPercent({ plannedOriginalPercent: plan?.takeProfit1SellPercent ?? config.tp1SellPercent, initialTokenAmount: position.initialTokenAmount, remainingTokenAmount: position.remainingTokenAmount }),
      sellReason: "TAKE_PROFIT_1",
      urgency: "medium",
      explanation: "Paper TP1 reached. Simulating first partial profit take.",
      triggerData: { currentReturnPct }
    };
  }
  if (!(plan?.takeProfit2Hit ?? false) && currentReturnPct >= ((plan?.takeProfit2Multiple ?? config.tp2Multiple) - 1) * 100) {
    return {
      shouldSell: true,
      sellPercent: adjustedRemainingSellPercent({ plannedOriginalPercent: plan?.takeProfit2SellPercent ?? config.tp2SellPercent, initialTokenAmount: position.initialTokenAmount, remainingTokenAmount: position.remainingTokenAmount }),
      sellReason: "TAKE_PROFIT_2",
      urgency: "medium",
      explanation: "Paper TP2 reached. Simulating second partial profit take.",
      triggerData: { currentReturnPct }
    };
  }
  if (!(plan?.takeProfit3Hit ?? false) && currentReturnPct >= ((plan?.takeProfit3Multiple ?? config.tp3Multiple) - 1) * 100) {
    return {
      shouldSell: true,
      sellPercent: adjustedRemainingSellPercent({ plannedOriginalPercent: plan?.takeProfit3SellPercent ?? config.tp3SellPercent, initialTokenAmount: position.initialTokenAmount, remainingTokenAmount: position.remainingTokenAmount }),
      sellReason: "TAKE_PROFIT_3",
      urgency: "medium",
      explanation: "Paper TP3 reached. Simulating the final configured original-position allocation with no automatic moonbag.",
      triggerData: { currentReturnPct, moonbag: 0 }
    };
  }
  const postTp1Protection = evaluatePostTp1Protection({
    tp1Hit: plan?.takeProfit1Hit ?? false,
    currentReturnPct,
    maxGainPercent: position.maxGainPercent,
    tp1TriggerPercent: ((plan?.takeProfit1Multiple ?? config.tp1Multiple) - 1) * 100,
    protectiveFloorPercent: plan?.postTp1FloorPercent ?? undefined,
    trailingDistancePercent: plan?.trailingStopDistancePercent ?? config.trailingStopDistancePercent
  });
  if (postTp1Protection) return postTp1Protection;
  const maxGain = position.maxGainPercent;
  const trailingActivation = plan?.trailingStopActivationPercent ?? config.trailingStopActivationPercent;
  const trailingDistance = plan?.trailingStopDistancePercent ?? config.trailingStopDistancePercent;
  if (maxGain >= trailingActivation && currentReturnPct <= maxGain - trailingDistance) {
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
    const cohort = await walletCohortStateService.getForToken(position.tokenAddress, 15);
    try {
      await adaptiveExitShadowService.observe(updated ?? position, pair, cohort);
    } catch (error) {
      logger.warn("[ADAPTIVE_EXIT_OBSERVATION_ERROR]", {
        positionId,
        error: error instanceof Error ? error.message : "Unable to save paper-only market context."
      });
    }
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
