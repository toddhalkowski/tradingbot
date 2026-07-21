import { env } from "../config/env.js";
import { quickNodeClient } from "../integrations/quicknode/quickNodeClient.js";
import { quickNodeWebSocketManager } from "../integrations/quicknode/quickNodeWebSocket.js";
import { trackedWalletRepository } from "../db/repositories/trackedWalletRepository.js";
import { walletTrackingService } from "../services/walletTrackingService.js";
import { walletRebalanceService } from "../services/walletRebalanceService.js";
import { walletSubscriptionOrchestrator } from "../services/walletSubscriptionOrchestrator.js";
import { logger } from "../utils/logger.js";

let interval: NodeJS.Timeout | undefined;
let rankingInterval: NodeJS.Timeout | undefined;

async function pollActiveWallets() {
  if (!quickNodeClient.isConfigured()) return;
  try {
    const wallets = await trackedWalletRepository.active();
    for (const wallet of wallets) {
      const signatures = await quickNodeClient.getSignaturesForAddress(wallet.address, { limit: 5 }).catch((error) => {
        logger.warn("Wallet polling failed", { wallet: wallet.address, error: error instanceof Error ? error.message : "Unknown error" });
        return [];
      });

      for (const signature of signatures.reverse()) {
        await walletTrackingService.safeProcessSignature(wallet.id, signature.signature, { evaluateBuyOpportunity: true });
      }
    }
  } catch (error) {
    logger.warn("Wallet polling skipped because wallet storage is unavailable", { error: error instanceof Error ? error.message : "Unknown error" });
  }
}

async function subscribeActiveWallets() {
  if (!env.enableQuickNodeWebSocket || !quickNodeWebSocketManager.isConfigured()) return;
  try {
    const wallets = await trackedWalletRepository.active();
    for (const wallet of wallets) {
      await walletSubscriptionOrchestrator.subscribe(wallet, (signature) => {
        void walletTrackingService.safeProcessSignature(wallet.id, signature, { evaluateBuyOpportunity: true });
      });
    }
  } catch (error) {
    logger.warn("Wallet websocket subscription skipped because wallet storage is unavailable", { error: error instanceof Error ? error.message : "Unknown error" });
  }
}

export function startWalletTrackingWorker() {
  if (!env.enableQuickNodeWalletTracking) {
    logger.info("QuickNode wallet tracking is disabled.");
    return;
  }

  if (!quickNodeClient.isConfigured()) {
    logger.warn("QuickNode wallet tracking is enabled but RPC URL is missing.");
    return;
  }

  if (env.enableWalletRanking) {
    void walletRebalanceService.rebalance().catch((error) => {
      logger.warn("Wallet ranking rebalance failed", { error: error instanceof Error ? error.message : "Unknown error" });
    });
  }

  void subscribeActiveWallets();
  void pollActiveWallets();

  if (!interval) {
    interval = setInterval(() => {
      void pollActiveWallets();
    }, env.walletTrackingPollIntervalMs);
  }

  if (env.enableWalletRanking && !rankingInterval) {
    rankingInterval = setInterval(() => {
      void walletRebalanceService.rebalance()
        .then(() => subscribeActiveWallets())
        .catch((error) => logger.warn("Scheduled wallet ranking rebalance failed", { error: error instanceof Error ? error.message : "Unknown error" }));
    }, env.walletRankingIntervalMinutes * 60_000);
  }

  logger.info("QuickNode wallet tracking worker started.", {
    websocketEnabled: env.enableQuickNodeWebSocket,
    pollingIntervalMs: env.walletTrackingPollIntervalMs,
    maxTrackedWallets: env.maxTrackedWallets
  });
}
