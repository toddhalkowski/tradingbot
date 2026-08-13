import { pairMetricSnapshotRepository } from "../db/repositories/pairMetricSnapshotRepository.js";
import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { sellSignalEventRepository } from "../db/repositories/sellSignalEventRepository.js";
import { tokenEnrichmentService } from "./tokenEnrichmentService.js";
import { evaluateSellSignal, type PairMetricSnapshotLike, type PaperPositionLike } from "./sellSignalEngine.js";
import { walletCohortStateService } from "./walletCohortState.js";
import { logger } from "../utils/logger.js";

async function getFreshSnapshot(position: PaperPositionLike): Promise<PairMetricSnapshotLike> {
  const existing = await pairMetricSnapshotRepository.latestForTokenOrPair({
    tokenAddress: position.tokenAddress,
    pairAddress: position.pairAddress
  });

  if (existing) return existing;

  const enriched = await tokenEnrichmentService.enrichToken(position.chainId || "solana", position.tokenAddress);
  if (!enriched || !enriched.priceUsd) {
    throw new Error("No DEX Screener pair snapshot is available for this paper position.");
  }

  const cohort = await walletCohortStateService.getForToken(position.tokenAddress, 5);
  const created = await pairMetricSnapshotRepository.createFromPair(enriched, {
    buys5m: cohort.buyClusterCount15m,
    sells5m: cohort.sellClusterCount15m
  });

  if (!created) {
    throw new Error("DEX Screener pair did not include a usable USD price.");
  }

  return created;
}

export const sellSignalService = {
  async resolveOpenPosition(input: { positionId?: string; tokenAddress?: string; pairAddress?: string }) {
    if (input.positionId) {
      return paperPositionRepository.findById(input.positionId);
    }
    return paperPositionRepository.findOpenByTokenOrPair({
      tokenAddress: input.tokenAddress,
      pairAddress: input.pairAddress
    });
  },

  async preview(input: { positionId?: string; tokenAddress?: string; pairAddress?: string }) {
    const position = await this.resolveOpenPosition(input);
    if (!position) {
      throw new Error("Open paper position not found for sell-signal preview.");
    }

    const snapshot = await getFreshSnapshot(position);
    const cohort = await walletCohortStateService.getForToken(position.tokenAddress, 15);
    const preview = evaluateSellSignal(position, snapshot, cohort);
    return {
      position,
      snapshot,
      cohort,
      preview,
      simulatedFill: null,
      disclaimer: "Paper-trade signal only. No real trade is executed and this is not financial advice."
    };
  },

  async listOpenPositionsWithSignals(limit = 50) {
    const positions = await paperPositionRepository.listOpen(limit);
    const rows = await Promise.all(
      positions.map(async (position) => {
        const startedAt = Date.now();
        try {
          const snapshot = await getFreshSnapshot(position);
          const cohort = await walletCohortStateService.getForToken(position.tokenAddress, 15);
          const preview = evaluateSellSignal(position, snapshot, cohort);
          const latencyMs = Date.now() - startedAt;
          logger.info("[SELL_SIGNAL_EVALUATED]", {
            positionId: position.id,
            tokenAddress: position.tokenAddress,
            action: preview.action,
            signalType: preview.signalType,
            latencyMs
          });
          return {
            position,
            snapshot,
            cohort,
            preview,
            simulatedFill: null,
            latencyMs
          };
        } catch (error) {
          return {
            position,
            snapshot: null,
            cohort: { buyClusterCount15m: 0, sellClusterCount15m: 0 },
            preview: null,
            simulatedFill: null,
            latencyMs: Date.now() - startedAt,
            error: error instanceof Error ? error.message : "Unable to evaluate sell signal."
          };
        }
      })
    );

    return rows;
  },

  async evaluateAndPersistOpenPositions(limit = 50) {
    const rows = await this.listOpenPositionsWithSignals(limit);

    for (const row of rows) {
      if (!row.preview || !row.snapshot) continue;

      if (row.preview.action !== "HOLD") {
        await sellSignalEventRepository.create({
          preview: row.preview,
          tokenAddress: row.position.tokenAddress,
          pairAddress: row.position.pairAddress,
          priceUsd: row.snapshot.priceUsd,
          liquidityUsd: row.snapshot.liquidityUsd,
          walletSellClusterCount: row.cohort.sellClusterCount15m,
          simulatedFillPriceUsd: null,
          expectedSlippageBps: 0,
          latencyMs: row.latencyMs
        });

        logger.info("[SELL_SIGNAL_TRIGGERED]", {
          positionId: row.position.id,
          tokenAddress: row.position.tokenAddress,
          action: row.preview.action,
          signalType: row.preview.signalType
        });

        logger.info("[LEGACY_SELL_SIGNAL_TELEMETRY_ONLY]", {
          positionId: row.position.id,
          action: row.preview.action,
          authoritativeExecutor: "paperPositionMonitorService"
        });
      }
    }

    logger.info("[SELL_SIGNAL_EVALUATOR]", {
      evaluated: rows.length,
      actionable: rows.filter((row) => row.preview && row.preview.action !== "HOLD").length
    });

    return rows;
  },

  async telemetry() {
    const [openPositions, events] = await Promise.all([
      paperPositionRepository.listOpen(500),
      sellSignalEventRepository.telemetry()
    ]);

    return {
      openPositionCount: openPositions.length,
      ...events
    };
  }
};
