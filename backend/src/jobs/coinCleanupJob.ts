import { coinIngestionService } from "../services/coinIngestionService.js";

const DAY_MS = 24 * 60 * 60 * 1000;

let cleanupInterval: NodeJS.Timeout | undefined;

export function startCoinCleanupJob() {
  if (cleanupInterval) return;

  cleanupInterval = setInterval(() => {
    coinIngestionService
      .cleanupInactiveCoins()
      .then((result) => {
        console.log(
          `Coin cleanup completed. Deleted ${result.deleted} inactive records ` +
          `(${result.legacyCoinsDeleted} catalog coins, ${result.discoveredTokensDeleted} discovery tokens).`
        );
      })
      .catch((error) => {
        console.error(error instanceof Error ? error.message : "Coin cleanup failed.");
      });
  }, DAY_MS);
}

export function stopCoinCleanupJob() {
  if (!cleanupInterval) return;
  clearInterval(cleanupInterval);
  cleanupInterval = undefined;
}
