import { env } from "../config/env.js";
import { trackedWalletRepository, mapTrackedWallet } from "../db/repositories/trackedWalletRepository.js";
import { walletTransactionRepository, mapWalletTransaction } from "../db/repositories/walletTransactionRepository.js";
import { walletEventRepository, mapWalletEvent } from "../db/repositories/walletEventRepository.js";
import { walletTrackingMetricRepository } from "../db/repositories/walletTrackingMetricRepository.js";
import { walletTrackingErrorRepository } from "../db/repositories/walletTrackingErrorRepository.js";
import { quickNodeClient } from "../integrations/quicknode/quickNodeClient.js";
import type { ParsedWalletEvent } from "../integrations/quicknode/quickNodeTypes.js";
import { tokenEnrichmentService } from "./tokenEnrichmentService.js";
import { walletEventParser } from "./walletEventParser.js";
import { walletSnapshotService } from "./walletSnapshotService.js";
import { walletTelegramAlertService } from "./walletTelegramAlertService.js";
import { walletCandidateService } from "./walletCandidateService.js";
import { walletEligibilityService } from "./walletEligibilityService.js";
import { walletEventDedupe } from "../integrations/quicknode/quickNodeSubscriptions.js";
import { paperPositionRepository } from "../db/repositories/paperPositionRepository.js";
import { isValidSolanaAddress, normalizeSolanaAddress } from "../utils/solanaAddress.js";
import { logger } from "../utils/logger.js";

async function enrichEvent(event: ParsedWalletEvent) {
  if (!event.tokenMint) return null;
  return tokenEnrichmentService.enrichToken("solana", event.tokenMint).catch(() => null);
}

export const walletTrackingService = {
  isConfigured() {
    return quickNodeClient.isConfigured();
  },

  async listWallets() {
    const rows = await trackedWalletRepository.list();
    return rows.map(mapTrackedWallet);
  },

  async getWalletDetail(id: string) {
    const wallet = await trackedWalletRepository.find(id);
    if (!wallet) return undefined;
    const [events, transactions, holdings] = await Promise.all([
      walletEventRepository.recentBuySell(wallet.id, 50),
      walletTransactionRepository.list(wallet.id, 50),
      import("../db/repositories/walletBalanceRepository.js").then((module) => module.walletBalanceRepository.list(wallet.id))
    ]);

    return {
      wallet: mapTrackedWallet(wallet),
      recentEvents: events.map(mapWalletEvent),
      recentBuys: events.filter((event) => event.eventType === "BUY").map(mapWalletEvent),
      recentSells: events.filter((event) => event.eventType === "SELL").map(mapWalletEvent),
      recentTransactions: transactions.map(mapWalletTransaction),
      currentHoldings: holdings.map((row) => ({
        id: row.id,
        walletId: row.walletId,
        tokenMint: row.tokenMint,
        tokenSymbol: row.tokenSymbol,
        tokenName: row.tokenName,
        amount: row.amount ? Number(row.amount.toString()) : null,
        uiAmount: row.uiAmount ? Number(row.uiAmount.toString()) : null,
        priceUsd: row.priceUsd ? Number(row.priceUsd.toString()) : null,
        valueUsd: row.valueUsd ? Number(row.valueUsd.toString()) : null,
        lastUpdatedAt: row.lastUpdatedAt.toISOString()
      })),
      trackingStatus: wallet.trackingStatus,
      aiSummary: "QuickNode wallet tracking uses public Solana data only. No private keys, signing, or trade execution is enabled.",
      riskScore: wallet.riskScore ?? 0
    };
  },

  async addWallet(input: { name: string; address: string; label?: string; notes?: string; backfill?: boolean }) {
    const address = normalizeSolanaAddress(input.address);
    if (!isValidSolanaAddress(address)) {
      throw new Error("Invalid Solana wallet address.");
    }

    const wallet = await trackedWalletRepository.create({
      name: input.name,
      address,
      label: input.label,
      notes: input.notes
    });
    await walletCandidateService.add({ address, source: "manual" }).catch(() => undefined);

    if (quickNodeClient.isConfigured() && walletEligibilityService.canBeLiveTracked(wallet.trackingStatus, wallet.isBlacklisted)) {
      await walletSnapshotService.refresh(wallet.id, wallet.address);
      if (input.backfill !== false && env.enableWalletBackfill) {
        void import("./walletBackfillService.js").then((module) => module.walletBackfillService.backfillWallet(wallet.id, { limit: env.quickNodeBackfillLimit }));
      }
    }

    const updated = await trackedWalletRepository.find(wallet.id);
    return mapTrackedWallet(updated ?? wallet);
  },

  async updateWallet(id: string, input: { name?: string; label?: string; notes?: string; isActive?: boolean }) {
    const wallet = await trackedWalletRepository.update(id, input);
    return wallet ? mapTrackedWallet(wallet) : undefined;
  },

  async deactivateWallet(id: string) {
    const wallet = await trackedWalletRepository.update(id, { isActive: false });
    return wallet ? mapTrackedWallet(wallet) : undefined;
  },

  async refreshSnapshot(id: string) {
    const wallet = await trackedWalletRepository.find(id);
    if (!wallet) throw new Error("Wallet not found.");
    return walletSnapshotService.refresh(wallet.id, wallet.address);
  },

  async processSignature(walletId: string, signature: string) {
    const wallet = await trackedWalletRepository.find(walletId);
    if (!wallet) throw new Error("Wallet not found.");
    const shouldSendWalletAlert = walletEligibilityService.canBeLiveTracked(wallet.trackingStatus, wallet.isBlacklisted);

    const dedupeMs = env.walletEventDedupeMinutes * 60_000;
    if (walletEventDedupe.has(`${wallet.address}:${signature}`) || await walletTransactionRepository.exists(signature)) {
      logger.info("[WALLET_EVENT_SKIPPED_DUPLICATE]", { wallet: wallet.address, signature });
      return undefined;
    }
    walletEventDedupe.add(`${wallet.address}:${signature}`, dedupeMs);

    const pipelineStartedAt = Date.now();
    const fetchStartedAt = Date.now();
    const transaction = await quickNodeClient.getTransaction(signature);
    const quicknodeFetchMs = Date.now() - fetchStartedAt;
    if (!transaction) throw new Error(`QuickNode returned no transaction for ${signature}.`);

    const { event, parseMs } = walletEventParser.measureParse(wallet.address, signature, transaction);

    const enrichmentStartedAt = Date.now();
    const market = await enrichEvent(event);
    const dexEnrichmentMs = Date.now() - enrichmentStartedAt;

    const telegramStartedAt = Date.now();
    const telegramResult = shouldSendWalletAlert
      ? await walletTelegramAlertService.sendWalletEventAlert({
          walletName: wallet.name,
          walletAddress: wallet.address,
          event,
          market
        })
      : { ok: false, latencyMs: 0, retryCount: 0, errorMessage: "Wallet is not active top or manually pinned." };
    const telegramMs = Date.now() - telegramStartedAt || telegramResult.latencyMs;

    const dbStartedAt = Date.now();
    const tx = await walletTransactionRepository.upsert({
      walletId: wallet.id,
      signature,
      slot: event.slot,
      blockTime: event.eventTime,
      feeLamports: event.feeLamports,
      status: transaction.meta?.err ? "failed" : "confirmed",
      rawTransactionJson: transaction
    });
    const savedEvent = await walletEventRepository.create({
      walletId: wallet.id,
      transactionId: tx.id,
      eventType: event.eventType,
      tokenMint: event.tokenMint,
      tokenSymbol: market?.tokenSymbol ?? null,
      tokenName: market?.tokenName ?? null,
      amount: event.amount,
      priceUsd: market?.priceUsd ?? null,
      valueUsd: market?.priceUsd && event.amount ? market.priceUsd * event.amount : null,
      solChange: event.solChange,
      quoteToken: market?.quoteTokenSymbol ?? null,
      parserConfidence: event.parserConfidence,
      dexScreenerUrl: market?.dexScreenerUrl ?? null,
      pairAddress: market?.pairAddress ?? null,
      marketCap: market?.marketCap ?? market?.fdv ?? null,
      liquidityUsd: market?.liquidityUsd ?? null,
      volume24h: market?.volume24h ?? null,
      eventTime: event.eventTime
    });
    if (
      shouldSendWalletAlert &&
      event.eventType === "BUY" &&
      event.tokenMint &&
      market?.pairAddress &&
      market.priceUsd &&
      event.amount &&
      event.amount > 0
    ) {
      const notionalUsd = market.priceUsd * event.amount;
      await paperPositionRepository.create({
        sourceWallet: wallet.address,
        tokenAddress: event.tokenMint,
        pairAddress: market.pairAddress,
        chainId: market.chainId,
        dexId: market.dexId ?? null,
        entryTs: event.eventTime ?? new Date(),
        entryPriceUsd: market.priceUsd,
        quantity: event.amount,
        notionalUsd
      }).catch((error) => {
        logger.warn("[PAPER_POSITION_CREATE_FAILED]", {
          wallet: wallet.address,
          tokenAddress: event.tokenMint,
          signature,
          error: error instanceof Error ? error.message : "Unknown paper position error"
        });
      });
    }
    await trackedWalletRepository.markProcessed(wallet.id, signature);
    const dbSaveMs = Date.now() - dbStartedAt;
    const totalPipelineMs = Date.now() - pipelineStartedAt;

    await walletTrackingMetricRepository.create({
      walletId: wallet.id,
      eventSignature: signature,
      quicknodeFetchMs,
      parseMs,
      dexEnrichmentMs,
      telegramMs,
      dbSaveMs,
      totalPipelineMs
    });

    logger.info("[WALLET_TRACKING_LATENCY]", {
      wallet: wallet.address,
      signature,
      quicknodeFetchMs,
      parseMs,
      dexEnrichmentMs,
      telegramMs,
      dbSaveMs,
      totalPipelineMs
    });

    return mapWalletEvent(savedEvent);
  },

  async safeProcessSignature(walletId: string, signature: string) {
    try {
      return await this.processSignature(walletId, signature);
    } catch (error) {
      const wallet = await trackedWalletRepository.find(walletId).catch(() => undefined);
      await walletTrackingErrorRepository.create({
        walletId,
        address: wallet?.address,
        signature,
        source: "walletTrackingService.processSignature",
        errorMessage: error instanceof Error ? error.message : "Unknown wallet tracking error.",
        rawErrorJson: error instanceof Error ? { name: error.name, message: error.message } : { error }
      }).catch(() => undefined);
      logger.warn("Wallet signature processing failed", { walletId, signature, error: error instanceof Error ? error.message : "Unknown error" });
      return undefined;
    }
  }
};
