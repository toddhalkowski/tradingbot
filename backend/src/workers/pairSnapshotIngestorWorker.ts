import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { pairMetricSnapshotRepository } from "../db/repositories/pairMetricSnapshotRepository.js";
import { tokenEnrichmentService } from "../services/tokenEnrichmentService.js";
import { walletCohortStateService } from "../services/walletCohortState.js";
import { logger } from "../utils/logger.js";
import { runtimeSafetyService } from "../services/runtimeSafetyService.js";
import { positionMarketTimelineRepository } from "../db/repositories/positionMarketTimelineRepository.js";
import { getLatestMarketIntelligence } from "../services/buyStrategy/marketIntelligenceService.js";

export async function ingestSnapshotsForOpenPaperPositions(limit = 100) {
  const positions = await paperPositionRepository.listOpen(limit);
  let saved = 0;

  for (const position of positions) {
    const chainId = position.chainId;
    const tokenAddress = position.tokenAddress;
    try {
      const pair = await tokenEnrichmentService.enrichToken(chainId || "solana", tokenAddress);
      if (!pair?.priceUsd) continue;
      const cohort = await walletCohortStateService.getForToken(tokenAddress, 5);
      const snapshot = await pairMetricSnapshotRepository.createFromPair(pair, {
        buys5m: cohort.buyClusterCount15m,
        sells5m: cohort.sellClusterCount15m
      });
      if (snapshot) {
        saved += 1;
        const intelligence = getLatestMarketIntelligence(tokenAddress);
        await positionMarketTimelineRepository.append({
          paperPositionId: position.id,
          tokenAddress,
          pairAddress: pair.pairAddress,
          observedAt: new Date(snapshot.observedAt ?? Date.now()),
          marketSnapshot: snapshot as unknown as Record<string, unknown>,
          intelligence: intelligence ? { ...intelligence } : {},
          participantContext: intelligence ? {
            actualUniqueParticipants5m: intelligence.actualUniqueParticipants5m,
            trackedUniqueBuyers15m: intelligence.trackedUniqueBuyers15m,
            trackedUniqueSellers15m: intelligence.trackedUniqueSellers15m
          } : {},
          source: "pair_metric_snapshot",
          sourceObservationId: String(snapshot.id)
        });
      }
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
    await runtimeSafetyService.heartbeat("pair-snapshot", "RUNNING").catch(() => undefined);
    try {
      const result = await ingestSnapshotsForOpenPaperPositions();
      await runtimeSafetyService.heartbeat("pair-snapshot", "OK", result).catch(() => undefined);
    } catch (error) {
      await runtimeSafetyService.heartbeat("pair-snapshot", "ERROR", {
        error: error instanceof Error ? error.message : String(error)
      }).catch(() => undefined);
      throw error;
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
