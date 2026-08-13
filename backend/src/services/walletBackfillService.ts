import { env } from "../config/env.js";
import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";
import { trackedWalletRepository } from "../db/repositories/trackedWalletRepository.js";
import { walletTransactionRepository } from "../db/repositories/walletTransactionRepository.js";
import { walletTrackingService } from "./walletTrackingService.js";
import { logger } from "../utils/logger.js";

export const walletBackfillService = {
  async backfillWallet(walletId: string, options: { limit?: number } = {}) {
    const wallet = await trackedWalletRepository.find(walletId);
    if (!wallet) throw new Error("Wallet not found.");
    if (!solanaReadClient.isConfigured()) throw new Error("Solana read RPC is not configured.");

    const limit = Math.min(options.limit ?? env.quickNodeBackfillLimit, env.quickNodeBackfillLimit);
    const signatures = await solanaReadClient.getSignaturesForAddress(wallet.address, { limit, priority: "QUALIFIED_WALLET" });
    let processed = 0;
    let skipped = 0;
    let lastSignature: string | undefined;

    for (const signatureInfo of signatures) {
      if (await walletTransactionRepository.exists(signatureInfo.signature)) {
        skipped += 1;
        continue;
      }
      await walletTrackingService.safeProcessSignature(wallet.id, signatureInfo.signature);
      processed += 1;
      lastSignature = signatureInfo.signature;
    }

    await trackedWalletRepository.markBackfilled(wallet.id, lastSignature ?? signatures[0]?.signature);
    logger.info("Wallet backfill complete", { wallet: wallet.address, processed, skipped });

    return {
      walletId: wallet.id,
      address: wallet.address,
      fetched: signatures.length,
      processed,
      skipped
    };
  },

  async backfillActiveWallets() {
    const wallets = await trackedWalletRepository.active();
    const results = [];
    for (const wallet of wallets) {
      results.push(await this.backfillWallet(wallet.id, { limit: Math.min(20, env.quickNodeBackfillLimit) }).catch((error) => ({
        walletId: wallet.id,
        address: wallet.address,
        error: error instanceof Error ? error.message : "Backfill failed."
      })));
    }
    return results;
  }
};
