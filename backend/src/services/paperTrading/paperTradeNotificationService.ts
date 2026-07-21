import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { telegramClient } from "../../integrations/telegram/telegramClient.js";
import { logger } from "../../utils/logger.js";

function esc(value: string | number | null | undefined) {
  return String(value ?? "N/A").replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

function usd(value: number | null | undefined, decimals = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

export const paperTradeNotificationService = {
  async sendPaperBuyFilled(input: {
    tokenSymbol?: string | null;
    tokenName?: string | null;
    tokenAddress: string;
    dexScreenerUrl?: string | null;
    sizeUsd: number;
    fillPriceUsd: number;
    tokenAmount: number;
    recommendation?: string | null;
    buyScore?: number | null;
    setupType?: string | null;
    marketCap?: number | null;
    liquidityUsd?: number | null;
    volume1h?: number | null;
    stopLossPercent: number;
    tp1Multiple: number;
    tp1SellPercent: number;
    tp2Multiple: number;
    tp2SellPercent: number;
    tp3Multiple: number;
    tp3SellPercent: number;
    moonbagPercent: number;
  }) {
    if (!getPaperTradingConfig().telegramEnabled) return { ok: false, errorMessage: "Paper Telegram disabled." };
    const text = [
      "🧪 PAPER BUY FILLED",
      "",
      `Token: $${esc(input.tokenSymbol)} \\- ${esc(input.tokenName)}`,
      `Size: ${esc(usd(input.sizeUsd))}`,
      `Fill Price: ${esc(input.fillPriceUsd)}`,
      `Token Amount: ${esc(Math.floor(input.tokenAmount).toLocaleString("en-US"))}`,
      "",
      `Signal: ${esc(input.recommendation)} · Score ${esc(input.buyScore)}/100 · ${esc(input.setupType)}`,
      "",
      `Market Cap: ${esc(usd(input.marketCap, 0))}`,
      `Liquidity: ${esc(usd(input.liquidityUsd, 0))}`,
      `Volume 1h: ${esc(usd(input.volume1h, 0))}`,
      "",
      `Plan: Stop ${esc(input.stopLossPercent)}% · TP1 ${esc(input.tp1Multiple)}x sell ${esc(input.tp1SellPercent)}% · TP2 ${esc(input.tp2Multiple)}x sell ${esc(input.tp2SellPercent)}% · TP3 ${esc(input.tp3Multiple)}x sell ${esc(input.tp3SellPercent)}% · Moonbag ${esc(input.moonbagPercent)}%`,
      "",
      esc(input.dexScreenerUrl),
      "",
      `Contract: \`${esc(input.tokenAddress)}\``,
      "",
      "Paper trade only\\. No real funds used\\."
    ].join("\n");
    const result = await telegramClient.sendMessage(text);
    logger.info(result.ok ? "[PAPER_TELEGRAM_SENT]" : "[PAPER_TELEGRAM_FAILED]", { type: "buy", tokenAddress: input.tokenAddress, error: result.errorMessage });
    return result;
  },

  async sendPaperSellFilled(input: {
    tokenSymbol?: string | null;
    tokenName?: string | null;
    dexScreenerUrl?: string | null;
    reason: string;
    soldPercent: number;
    fillPriceUsd: number;
    realizedPnlUsd: number;
    realizedPnlPercent: number;
    remainingPercent: number;
    entryPriceUsd: number;
    currentPriceUsd: number;
    maxGainPercent: number;
  }) {
    if (!getPaperTradingConfig().telegramEnabled) return { ok: false, errorMessage: "Paper Telegram disabled." };
    const text = [
      "🧪 PAPER SELL FILLED",
      "",
      `Token: $${esc(input.tokenSymbol)} \\- ${esc(input.tokenName)}`,
      `Reason: ${esc(input.reason)}`,
      `Sold: ${esc(input.soldPercent.toFixed(1))}%`,
      `Fill Price: ${esc(input.fillPriceUsd)}`,
      "",
      `Realized: ${esc(usd(input.realizedPnlUsd))}`,
      `Return: ${esc(input.realizedPnlPercent.toFixed(1))}%`,
      `Remaining Position: ${esc(input.remainingPercent.toFixed(1))}%`,
      "",
      `Entry: ${esc(input.entryPriceUsd)}`,
      `Current: ${esc(input.currentPriceUsd)}`,
      `Max Gain: ${esc(input.maxGainPercent.toFixed(1))}%`,
      "",
      esc(input.dexScreenerUrl),
      "",
      "Paper trade only\\. No real funds used\\."
    ].join("\n");
    const result = await telegramClient.sendMessage(text);
    logger.info(result.ok ? "[PAPER_TELEGRAM_SENT]" : "[PAPER_TELEGRAM_FAILED]", { type: "sell", reason: input.reason, error: result.errorMessage });
    return result;
  },

  async sendRealTradeBlocked() {
    const result = await telegramClient.sendMessage("🚫 Real trade attempt blocked\\. Paper mode is active\\.");
    logger.warn("[REAL_TRADE_BLOCKED]", { telegramSent: result.ok });
    return result;
  },

  async sendPostTradeLearningSummary(input: {
    tokenSymbol?: string | null;
    tokenAddress: string;
    outcomeLabel: string;
    tradeQualityScore: number;
    finalReturnPercent: number;
    maxGainPercent: number;
    holdTimeMinutes: number;
    exitReason?: string | null;
  }) {
    if (!getPaperTradingConfig().telegramEnabled) return { ok: false, errorMessage: "Paper Telegram disabled." };
    const text = [
      "🧠 PAPER TRADE LEARNING",
      "",
      `Token: $${esc(input.tokenSymbol)} `,
      `Outcome: ${esc(input.outcomeLabel)}`,
      `Quality Score: ${esc(input.tradeQualityScore)}/100`,
      `Final Return: ${esc(input.finalReturnPercent.toFixed(1))}%`,
      `Max Gain: ${esc(input.maxGainPercent.toFixed(1))}%`,
      `Hold Time: ${esc(input.holdTimeMinutes)} min`,
      `Exit Reason: ${esc(input.exitReason)}`,
      "",
      `Contract: \`${esc(input.tokenAddress)}\``,
      "",
      "Learning summary only\\. Paper trading remains active\\. Not financial advice\\."
    ].join("\n");
    const result = await telegramClient.sendMessage(text);
    logger.info(result.ok ? "[PAPER_LEARNING_TELEGRAM_SENT]" : "[PAPER_LEARNING_TELEGRAM_FAILED]", {
      outcome: input.outcomeLabel,
      tokenAddress: input.tokenAddress,
      error: result.errorMessage
    });
    return result;
  }
};
