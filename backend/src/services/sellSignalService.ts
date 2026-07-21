import { pairMetricSnapshotRepository } from "../db/repositories/pairMetricSnapshotRepository.js";
import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { sellSignalEventRepository } from "../db/repositories/sellSignalEventRepository.js";
import { tokenEnrichmentService } from "./tokenEnrichmentService.js";
import { simulatePaperSellFill } from "./paperExecutionSimulator.js";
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

function calculateRealized(position: PaperPositionLike, fillPriceUsd: number) {
  const valueAtExit = fillPriceUsd * position.quantity;
  const realizedPnlUsd = valueAtExit - position.notionalUsd;
  const realizedReturnPct = position.notionalUsd > 0 ? (realizedPnlUsd / position.notionalUsd) * 100 : 0;
  return { realizedPnlUsd, realizedReturnPct };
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
    const fill = simulatePaperSellFill(snapshot, preview.action);

    return {
      position,
      snapshot,
      cohort,
      preview,
      simulatedFill: fill,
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
            simulatedFill: simulatePaperSellFill(snapshot, preview.action),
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
      if (!row.preview || !row.snapshot || !row.simulatedFill) continue;

      await paperPositionRepository.updatePeaks(
        row.position.id,
        row.preview.updatedPeaks.peakPriceUsd,
        row.preview.updatedPeaks.peakLiquidityUsd
      );

      if (row.preview.action !== "HOLD") {
        await sellSignalEventRepository.create({
          preview: row.preview,
          tokenAddress: row.position.tokenAddress,
          pairAddress: row.position.pairAddress,
          priceUsd: row.snapshot.priceUsd,
          liquidityUsd: row.snapshot.liquidityUsd,
          walletSellClusterCount: row.cohort.sellClusterCount15m,
          simulatedFillPriceUsd: row.simulatedFill.fillPriceUsd,
          expectedSlippageBps: row.simulatedFill.expectedSlippageBps,
          latencyMs: row.latencyMs
        });

        logger.info("[SELL_SIGNAL_TRIGGERED]", {
          positionId: row.position.id,
          tokenAddress: row.position.tokenAddress,
          action: row.preview.action,
          signalType: row.preview.signalType
        });

        if (row.preview.action === "SELL_PARTIAL") {
          await paperPositionRepository.markTp1(row.position.id);
          logger.info("[PAPER_POSITION_PARTIAL_EXIT]", {
            positionId: row.position.id,
            tokenAddress: row.position.tokenAddress,
            simulatedFillPriceUsd: row.simulatedFill.fillPriceUsd
          });
        }

        if (row.preview.action === "SELL_FULL") {
          const realized = calculateRealized(row.position, row.simulatedFill.fillPriceUsd);
          await paperPositionRepository.closePosition({
            id: row.position.id,
            exitPriceUsd: row.simulatedFill.fillPriceUsd,
            realizedPnlUsd: realized.realizedPnlUsd,
            realizedReturnPct: realized.realizedReturnPct,
            status: row.preview.signalType === "HARD_STOP_LOSS" ? "STOPPED" : "CLOSED"
          });
          logger.info("[PAPER_POSITION_FULL_EXIT]", {
            positionId: row.position.id,
            tokenAddress: row.position.tokenAddress,
            simulatedFillPriceUsd: row.simulatedFill.fillPriceUsd,
            realizedReturnPct: realized.realizedReturnPct
          });
        }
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
