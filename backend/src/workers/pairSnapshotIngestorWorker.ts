import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { pairMetricSnapshotRepository } from "../db/repositories/pairMetricSnapshotRepository.js";
import { tokenEnrichmentService } from "../services/tokenEnrichmentService.js";
import { walletCohortStateService } from "../services/walletCohortState.js";
import { logger } from "../utils/logger.js";

export async function ingestSnapshotsForOpenPaperPositions(limit = 100) {
  const positions = await paperPositionRepository.listOpen(limit);
  const uniqueTokens = Array.from(new Set(positions.map((position) => `${position.chainId}:${position.tokenAddress}`)));
  let saved = 0;

  for (const key of uniqueTokens) {
    const [chainId, tokenAddress] = key.split(":");
    try {
      const pair = await tokenEnrichmentService.enrichToken(chainId || "solana", tokenAddress);
      if (!pair?.priceUsd) continue;
      const cohort = await walletCohortStateService.getForToken(tokenAddress, 5);
      const snapshot = await pairMetricSnapshotRepository.createFromPair(pair, {
        buys5m: cohort.buyClusterCount15m,
        sells5m: cohort.sellClusterCount15m
      });
      if (snapshot) saved += 1;
    } catch (error) {
      logger.warn("[PAIR_SNAPSHOT_INGEST_ERROR]", {
        tokenAddress,
        error: error instanceof Error ? error.message : "Unknown snapshot ingestion error"
      });
    }
  }

  logger.info("[PAIR_SNAPSHOT_INGESTED]", { positions: positions.length, saved });
  return { positions: positions.length, saved };
}

export function startPairSnapshotIngestorWorker(intervalMs = 30_000) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await ingestSnapshotsForOpenPaperPositions();
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, intervalMs);

  void tick();

  return {
    stop() {
      clearInterval(timer);
    }
  };
}
