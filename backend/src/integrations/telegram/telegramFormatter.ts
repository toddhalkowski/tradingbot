import type { NormalizedDexPair } from "../dexScreener/dexScreenerTypes.js";
import type { SignalScore } from "../../services/scoringService.js";
import { compactUsd, percent } from "../../utils/numberFormat.js";
import { pairAgeMinutes } from "../../utils/time.js";

function escapeMarkdown(value: string) {
  return value.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

function code(value: string) {
  return `\`${escapeMarkdown(value)}\``;
}

export function formatTelegramAlert(pair: NormalizedDexPair, score: SignalScore) {
  const ageMinutes = pairAgeMinutes(pair.pairCreatedAt);
  const why = score.reasons.slice(0, 5).map((reason) => `✅ ${escapeMarkdown(reason)}`).join("\n");

  return [
    "🚨 *New Solana Meme Coin Alert*",
    "",
    `Token: *$${escapeMarkdown(pair.tokenSymbol)}* \\- ${escapeMarkdown(pair.tokenName)}`,
    `Signal: *${escapeMarkdown(score.recommendation)}*`,
    `Score: *${score.score}/100*`,
    "",
    `Price: ${escapeMarkdown(compactUsd(pair.priceUsd, 8))}`,
    `Liquidity: ${escapeMarkdown(compactUsd(pair.liquidityUsd))}`,
    `Market Cap: ${escapeMarkdown(compactUsd(pair.marketCap))}`,
    `FDV: ${escapeMarkdown(compactUsd(pair.fdv))}`,
    "",
    "*Volume:*",
    `5m: ${escapeMarkdown(compactUsd(pair.volume5m))}`,
    `1h: ${escapeMarkdown(compactUsd(pair.volume1h))}`,
    `24h: ${escapeMarkdown(compactUsd(pair.volume24h))}`,
    "",
    "*Txns:*",
    `5m: ${pair.buys5m} buys / ${pair.sells5m} sells`,
    `1h: ${pair.buys1h} buys / ${pair.sells1h} sells`,
    "",
    "*Price Change:*",
    `5m: ${escapeMarkdown(percent(pair.priceChange5m))}`,
    `1h: ${escapeMarkdown(percent(pair.priceChange1h))}`,
    `24h: ${escapeMarkdown(percent(pair.priceChange24h))}`,
    "",
    `Pair Age: ${ageMinutes === null ? "N/A" : `${ageMinutes} minutes`}`,
    `DEX: ${escapeMarkdown(pair.dexId ?? "N/A")}`,
    "",
    "*Why:*",
    why || "✅ Passed configured filters",
    "⚠️ High\\-risk meme coin",
    "",
    "*Dex Screener:*",
    pair.dexScreenerUrl ? escapeMarkdown(pair.dexScreenerUrl) : "N/A",
    "",
    "*Contract:*",
    code(pair.tokenAddress),
    "",
    "Personal alert only\\. Not financial advice\\."
  ].join("\n");
}

export function formatTelegramTestMessage() {
  return "TradingBot test notification: Telegram alerts are connected\\.";
}
