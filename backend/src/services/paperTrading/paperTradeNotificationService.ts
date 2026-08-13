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

export type PaperBuyNotificationInput = {
  strategyLane: "V3" | "V5" | "V8";
  strategyVersionLabel?: string;
  exitTemplateName?: string | null;
  tokenSymbol?: string | null; tokenName?: string | null; tokenAddress: string;
  dexScreenerUrl?: string | null; sizeUsd: number; fillPriceUsd: number; tokenAmount: number;
  recommendation?: string | null; buyScore?: number | null; setupType?: string | null;
  marketCap?: number | null; liquidityUsd?: number | null; volume1h?: number | null;
  stopLossPercent: number; tp1Multiple: number; tp1SellPercent: number;
  tp2Multiple: number; tp2SellPercent: number; tp3Multiple: number;
  tp3SellPercent: number; moonbagPercent: number;
};

export type PaperSellNotificationInput = {
  strategyLane: "V3" | "V5" | "V8";
  strategyVersionLabel?: string;
  exitTemplateName?: string | null;
  tokenSymbol?: string | null; tokenName?: string | null; dexScreenerUrl?: string | null;
  reason: string; soldPercent: number; fillPriceUsd: number; realizedPnlUsd: number;
  realizedPnlPercent: number; remainingPercent: number; entryPriceUsd: number;
  currentPriceUsd: number; maxGainPercent: number;
};

export function formatPaperBuyFilled(input: PaperBuyNotificationInput) {
  const strategyLabel = input.strategyVersionLabel ?? input.strategyLane;
  return [
    "⚡ *PAPER ENTRY EXECUTED*", "━━━━━━━━━━━━━━━━━━━━", "",
    `🧪 Strategy   *${esc(strategyLabel)}*`,
    input.exitTemplateName ? `🧭 Exit plan  *${esc(input.exitTemplateName)}*` : null,
    `🪙 *${esc(input.tokenSymbol)}*  ·  ${esc(input.tokenName)}`,
    `💵 Position   *${esc(usd(input.sizeUsd))}*`, `🎯 Fill price  \`${esc(input.fillPriceUsd)}\``,
    `📦 Tokens      ${esc(Math.floor(input.tokenAmount).toLocaleString("en-US"))}`, "",
    "▸ *ENTRY INTELLIGENCE*", `Signal  ${esc(input.recommendation)}  ·  Score *${esc(input.buyScore)}/100*`,
    `Setup   ${esc(input.setupType)}`, "", "▸ *MARKET SNAPSHOT*",
    `Market cap  ${esc(usd(input.marketCap, 0))}`, `Liquidity   ${esc(usd(input.liquidityUsd, 0))}`,
    `Volume 1h   ${esc(usd(input.volume1h, 0))}`, "", "▸ *EXIT PLAN*",
    `Stop  ${esc(input.stopLossPercent)}%`,
    `TP1  ${esc(input.tp1Multiple)}x / sell ${esc(input.tp1SellPercent)}%  ·  TP2  ${esc(input.tp2Multiple)}x / sell ${esc(input.tp2SellPercent)}%`,
    `TP3  ${esc(input.tp3Multiple)}x / sell ${esc(input.tp3SellPercent)}%${input.moonbagPercent > 0 ? `  ·  Moonbag ${esc(input.moonbagPercent)}%` : "  ·  No moonbag"}`, "",
    input.dexScreenerUrl ? `[View live chart ↗](${esc(input.dexScreenerUrl)})` : null,
    input.dexScreenerUrl ? "" : null, "", `CA  \`${esc(input.tokenAddress)}\``, "",
    "_Simulation only · No real funds used_"
  ].filter((line): line is string => line !== null).join("\n");
}

export function formatPaperSellFilled(input: PaperSellNotificationInput) {
  const strategyLabel = input.strategyVersionLabel ?? input.strategyLane;
  const profitable = input.realizedPnlUsd >= 0;
  return [
    `${profitable ? "🟢" : "🔴"} *PAPER EXIT EXECUTED*`, "━━━━━━━━━━━━━━━━━━━━", "",
    `🧪 Strategy   *${esc(strategyLabel)}*`,
    input.exitTemplateName ? `🧭 Exit plan  *${esc(input.exitTemplateName)}*` : null,
    `🪙 *${esc(input.tokenSymbol)}*  ·  ${esc(input.tokenName)}`, `⚙️ ${esc(input.reason)}`, "",
    `*${profitable ? "PROFIT CAPTURED" : "LOSS CLOSED"}*`,
    `Realized P/L  *${esc(usd(input.realizedPnlUsd))}*`, `Return        *${esc(input.realizedPnlPercent.toFixed(1))}%*`, "",
    "▸ *EXECUTION*", `Sold       ${esc(input.soldPercent.toFixed(1))}%`,
    `Remaining  ${esc(input.remainingPercent.toFixed(1))}%`, `Fill price \`${esc(input.fillPriceUsd)}\``, "",
    "▸ *TRADE PATH*", `Entry     \`${esc(input.entryPriceUsd)}\``, `Market    \`${esc(input.currentPriceUsd)}\``,
    `Peak gain  ${esc(input.maxGainPercent.toFixed(1))}%`, "",
    input.dexScreenerUrl ? `[View live chart ↗](${esc(input.dexScreenerUrl)})` : null,
    input.dexScreenerUrl ? "" : null, "_Simulation only · No real funds used_"
  ].filter((line): line is string => line !== null).join("\n");
}

export function resolvePaperNotificationStrategyLabel(input: {
  strategyLane: "V3" | "V5" | "V8";
  releaseKey?: string | null;
  paperAccountName?: string | null;
}) {
  if (input.strategyLane === "V3") return "V3";
  if (input.strategyLane === "V8") return "V8";
  if (/v7/i.test(input.releaseKey ?? "") || /v5-v7/i.test(input.paperAccountName ?? "")) return "V7";
  return "V5";
}

export const paperTradeNotificationService = {
  async sendPaperBuyFilled(input: PaperBuyNotificationInput) {
    if (!getPaperTradingConfig().telegramEnabled) return { ok: false, errorMessage: "Paper Telegram disabled." };
    const text = formatPaperBuyFilled(input);
    const result = await telegramClient.sendMessage(text);
    logger.info(result.ok ? "[PAPER_TELEGRAM_SENT]" : "[PAPER_TELEGRAM_FAILED]", { type: "buy", tokenAddress: input.tokenAddress, error: result.errorMessage });
    return result;
  },

  async sendPaperSellFilled(input: PaperSellNotificationInput) {
    if (!getPaperTradingConfig().telegramEnabled) return { ok: false, errorMessage: "Paper Telegram disabled." };
    const text = formatPaperSellFilled(input);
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
