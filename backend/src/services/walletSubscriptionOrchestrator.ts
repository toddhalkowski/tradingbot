import { env } from "../config/env.js";
import { trackedWalletRepository } from "../db/repositories/trackedWalletRepository.js";
import { solanaReadWebSocketManager } from "../integrations/solanaRead/solanaReadWebSocket.js";
import { logger } from "../utils/logger.js";

export const walletSubscriptionOrchestrator = {
  async subscribe(wallet: { id: string; address: string; trackingStatus: string; isBlacklisted: boolean }, onSignature: (signature: string) => void) {
    if (wallet.isBlacklisted || !["ACTIVE_TOP", "ACTIVE_TOP_150", "MANUAL_PINNED", "LEARNING_ACTIVE"].includes(wallet.trackingStatus)) {
      logger.info("[WALLET_SUBSCRIPTION_SKIPPED_LIMIT]", { wallet: wallet.address, reason: "wallet is not active top, learning active, or pinned" });
      return false;
    }
    if (solanaReadWebSocketManager.getStatus().activeSubscriptions >= env.maxActiveWalletSubscriptions) {
      logger.warn("[WALLET_SUBSCRIPTION_LIMIT_REACHED]", { maxActiveWalletSubscriptions: env.maxActiveWalletSubscriptions, wallet: wallet.address });
      return false;
    }
    solanaReadWebSocketManager.subscribeToWalletLogs(wallet.address, ({ signature }) => onSignature(signature));
    await trackedWalletRepository.setActiveSubscription(wallet.id, true);
    logger.info("[WALLET_SUBSCRIBED]", { wallet: wallet.address });
    return true;
  },

  async unsubscribe(wallet: { id: string; address: string }) {
    solanaReadWebSocketManager.unsubscribeFromWallet(wallet.address);
    await trackedWalletRepository.setActiveSubscription(wallet.id, false);
    logger.info("[WALLET_UNSUBSCRIBED]", { wallet: wallet.address });
  }
};
