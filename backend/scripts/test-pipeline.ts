import { env } from "../src/config/env.js";
import { dexScreenerClient } from "../src/integrations/dexScreener/dexScreenerClient.js";
import { notificationService } from "../src/services/notificationService.js";

const events = await dexScreenerClient.discoverSolanaEvents();
const tokenAddress = process.argv[2] ?? events[0]?.tokenAddress;

if (!tokenAddress) {
  console.error("No live Solana token discovered from DEX Screener.");
  process.exit(1);
}

const result = await notificationService.sendTokenAlert(tokenAddress);

console.log(
  JSON.stringify(
    {
      tokenAddress,
      chainId: env.alertChainId,
      ok: result.ok,
      skipped: "skipped" in result ? result.skipped : false,
      reason: "reason" in result ? result.reason : undefined,
      telegramMs: "telegramMs" in result ? result.telegramMs : undefined,
      totalToTelegramMs: "totalToTelegramMs" in result ? result.totalToTelegramMs : undefined,
      retryCount: "retryCount" in result ? result.retryCount : undefined,
      telegramMessageId: "telegramMessageId" in result ? result.telegramMessageId : undefined
    },
    null,
    2
  )
);
