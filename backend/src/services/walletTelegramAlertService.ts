import { env } from "../config/env.js";
import { telegramClient } from "../integrations/telegram/telegramClient.js";
import type { ParsedWalletEvent } from "../integrations/solanaRead/solanaReadTypes.js";
import type { NormalizedDexPair } from "../integrations/dexScreener/dexScreenerTypes.js";
import { compactUsd } from "../utils/numberFormat.js";
import { shortSolanaAddress } from "../utils/solanaAddress.js";

function escapeMarkdown(value: string) {
  return value.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

function formatNumber(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return "N/A";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(value);
}

export const walletTelegramAlertService = {
  async sendWalletEventAlert(input: {
    walletName: string;
    walletAddress: string;
    event: ParsedWalletEvent;
    market: NormalizedDexPair | null;
  }) {
    const { event, market } = input;
    if (!env.enableWalletTelegramAlerts || !telegramClient.isConfigured()) {
      return { ok: false, latencyMs: 0, retryCount: 0, errorMessage: "Wallet Telegram alerts are disabled or not configured." };
    }

    if (!["BUY", "SELL"].includes(event.eventType)) {
      return { ok: false, latencyMs: 0, retryCount: 0, errorMessage: "Event type is not configured for Telegram alerting." };
    }

    const solscanUrl = `https://solscan.io/tx/${event.signature}`;
    const text = [
      "🐋 *Smart Wallet Activity*",
      "",
      `Wallet: ${escapeMarkdown(input.walletName)}`,
      `Address: \`${escapeMarkdown(shortSolanaAddress(input.walletAddress))}\``,
      "",
      `Action: *${escapeMarkdown(event.eventType)}*`,
      `Token: ${escapeMarkdown(market ? `$${market.tokenSymbol} - ${market.tokenName}` : event.tokenMint ?? "Unknown token")}`,
      `Amount: ${escapeMarkdown(formatNumber(event.amount))}`,
      `Est\\. Value: ${escapeMarkdown(compactUsd(market?.priceUsd && event.amount ? market.priceUsd * event.amount : null))}`,
      `Price: ${escapeMarkdown(compactUsd(market?.priceUsd ?? null, 8))}`,
      "",
      "Market:",
      `Liquidity: ${escapeMarkdown(compactUsd(market?.liquidityUsd ?? null))}`,
      `Market Cap: ${escapeMarkdown(compactUsd(market?.marketCap ?? market?.fdv ?? null))}`,
      `Volume 24h: ${escapeMarkdown(compactUsd(market?.volume24h ?? null))}`,
      "",
      "Signal:",
      `Parser Confidence: ${event.parserConfidence}/100`,
      "",
      market?.dexScreenerUrl ? `Dex Screener:\n${escapeMarkdown(market.dexScreenerUrl)}` : "Dex Screener: N/A",
      "",
      `Tx:\n${escapeMarkdown(solscanUrl)}`,
      "",
      "Personal alert only\\. Not financial advice\\."
    ].join("\n");

    return telegramClient.sendMessage(text);
  }
};
