import { env } from "../config/env.js";
import { dexScreenerClient } from "../integrations/dexScreener/dexScreenerClient.js";
import { dexScreenerWebSocket } from "../integrations/dexScreener/dexScreenerWebSocket.js";
import { logger } from "../utils/logger.js";
import { notificationService } from "../services/notificationService.js";

let started = false;
let running = false;

async function runDiscoveryPass() {
  if (running) return;
  running = true;

  try {
    const events = await dexScreenerClient.discoverSolanaEvents();
    const addresses = events.map((event) => event.tokenAddress);
    logger.info("[DEX_DISCOVERY]", { events: events.length });

    await Promise.all(
      addresses.slice(0, 20).map((tokenAddress) =>
        notificationService
          .sendTokenAlert(tokenAddress, { backgroundSave: true })
          .catch((error) => logger.error("[ALERT_PIPELINE_ERROR]", { tokenAddress, error: error instanceof Error ? error.message : "Unknown alert error" }))
      )
    );
  } catch (error) {
    logger.error("[DEX_DISCOVERY_ERROR]", { error: error instanceof Error ? error.message : "Unknown DEX discovery error" });
  } finally {
    running = false;
  }
}

export function startTokenDiscoveryWorker() {
  if (started) return;
  started = true;

  const websocketStatus = dexScreenerWebSocket.start();
  logger.info("[DEX_DISCOVERY_START]", websocketStatus);

  if (!env.enableDexPollingFallback) return;

  void runDiscoveryPass();
  setInterval(() => {
    void runDiscoveryPass();
  }, env.alertDiscoveryIntervalMs);
}
