import { env } from "../../config/env.js";
import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { telegramClient } from "../../integrations/telegram/telegramClient.js";
import { logger } from "../../utils/logger.js";

function hasPrivateKeyLikeEnv() {
  return Object.keys(process.env).some((key) => {
    const upper = key.toUpperCase();
    return upper.includes("PRIVATE_KEY") || upper.includes("SEED_PHRASE") || upper.includes("WALLET_SECRET");
  });
}

export function assertPaperTradingEnabled() {
  if (!getPaperTradingConfig().enabled) {
    throw new Error("Paper trading is disabled.");
  }
}

export function assertRealTradingDisabled() {
  const config = getPaperTradingConfig();
  if (config.realTradingEnabled || config.realAutoBuyEnabled || config.realAutoSellEnabled) {
    logger.error("[REAL_TRADE_BLOCKED]", {
      realTradingEnabled: config.realTradingEnabled,
      realAutoBuyEnabled: config.realAutoBuyEnabled,
      realAutoSellEnabled: config.realAutoSellEnabled
    });
    void telegramClient.sendMessage("🚫 Real trade attempt blocked\\. Paper mode is active\\.");
    throw new Error("Real trading is disabled for this paper-trading build.");
  }
}

export function assertNoPrivateKeyLoaded() {
  if (hasPrivateKeyLikeEnv()) {
    logger.error("[REAL_TRADE_BLOCKED]", { reason: "Private key-like environment variable detected." });
    void telegramClient.sendMessage("🚫 Real trade attempt blocked\\. Paper mode is active\\.");
    throw new Error("Private key-like environment variables are not allowed in paper mode.");
  }
}

export function assertNoRealExecutionAttempt(action = "paper_trading") {
  if (action.toLowerCase().includes("jupiter") || action.toLowerCase().includes("sign") || action.toLowerCase().includes("submit")) {
    logger.error("[REAL_TRADE_BLOCKED]", { action });
    void telegramClient.sendMessage("🚫 Real trade attempt blocked\\. Paper mode is active\\.");
    throw new Error("Real execution attempts are blocked in paper mode.");
  }
}

export function assertPaperTradingOnly() {
  assertPaperTradingEnabled();
  assertRealTradingDisabled();
  assertNoPrivateKeyLoaded();
  assertNoRealExecutionAttempt("paper_trading_only");
  return {
    paperTradingEnabled: env.enablePaperTrading,
    realTradingEnabled: env.enableRealTrading,
    realAutoBuyEnabled: env.enableRealAutoBuy,
    realAutoSellEnabled: env.enableRealAutoSell,
    noPrivateKeyLoaded: !hasPrivateKeyLikeEnv()
  };
}
