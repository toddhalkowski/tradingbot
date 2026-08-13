import type { RequestHandler } from "express";
import { notificationService } from "../services/notificationService.js";
import { alertMetricRepository } from "../db/repositories/alertMetricRepository.js";
import { tokenRepository } from "../db/repositories/tokenRepository.js";
import { notificationRepository } from "../db/repositories/notificationRepository.js";
import { pairRepository } from "../db/repositories/pairRepository.js";
import { env } from "../config/env.js";
import { dexScreenerWebSocket } from "../integrations/dexScreener/dexScreenerWebSocket.js";
import { telegramClient } from "../integrations/telegram/telegramClient.js";
import { getSolanaReadHealth } from "../integrations/solanaRead/solanaReadHealth.js";
import { heliusHealthService } from "../services/heliusHealthService.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../db/client.js";

export const getHeliusHealth: RequestHandler = async (_req, res, next) => {
  try { res.json(await heliusHealthService.status()); } catch (error) { next(error); }
};

export const recordHeliusValidation: RequestHandler = async (req, res, next) => {
  try {
    const tokenAddress = String(req.body?.tokenAddress ?? "");
    const signalType = String(req.body?.signalType ?? "");
    const referenceSource = String(req.body?.referenceSource ?? "");
    if (!tokenAddress || !signalType || !referenceSource) {
      res.status(400).json({ error: "tokenAddress, signalType, and referenceSource are required." }); return;
    }
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO helius_signal_validations (token_address, transaction_signature, signal_type,
        predicted_value_json, reference_source, reference_value_json, is_match, notes)
      VALUES (${tokenAddress}, ${req.body?.transactionSignature ?? null}, ${signalType},
        ${(req.body?.predictedValue ?? {}) as Prisma.InputJsonValue}, ${referenceSource},
        ${(req.body?.referenceValue ?? {}) as Prisma.InputJsonValue}, ${req.body?.isMatch ?? null}, ${req.body?.notes ?? null})
      RETURNING id, validated_at AS "validatedAt"
    `;
    res.status(201).json(rows[0]);
  } catch (error) { next(error); }
};

export const getHeliusValidationSample: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT o.token_address AS "tokenAddress", o.observed_at AS "observedAt", o.creator_address AS "creatorAddress",
        o.creator_method AS "creatorMethod", o.creator_confidence AS "creatorConfidence",
        o.top_holder_percent AS "topHolderPercent", o.top_10_percent AS "top10Percent",
        o.common_funder_clusters AS "commonFunderClusters", o.connected_owner_count AS "connectedOwnerCount",
        o.signal_confidence AS "signalConfidence", o.missing_reasons_json AS "missingReasons", o.raw_json AS "raw"
      FROM token_onchain_observations o
      WHERE NOT EXISTS (SELECT 1 FROM helius_signal_validations v WHERE lower(v.token_address) = lower(o.token_address))
      ORDER BY o.observed_at DESC LIMIT 50
    `);
  } catch (error) { next(error); }
};

export const getNotifications: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await notificationService.getNotifications());
  } catch (error) {
    next(error);
  }
};

export const markNotificationRead: RequestHandler = async (req, res, next) => {
  try {
    res.json(await notificationService.markRead(String(req.params.id)));
  } catch (error) {
    next(error);
  }
};

export const getLiveTokens: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await tokenRepository.latest(50));
  } catch (error) {
    next(error);
  }
};

export const getLiveAlerts: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await notificationRepository.latestAlerts(50));
  } catch (error) {
    next(error);
  }
};

export const getLivePair: RequestHandler = async (req, res, next) => {
  try {
    const pair = await pairRepository.findByAddress(String(req.params.pairAddress));
    if (!pair) {
      res.status(404).json({ error: "Pair not found." });
      return;
    }
    res.json(pair);
  } catch (error) {
    next(error);
  }
};

export const getNotificationLatencyMetrics: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await alertMetricRepository.summary(100));
  } catch (error) {
    next(error);
  }
};

export const sendTelegramTest: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await notificationService.sendTelegramTest());
  } catch (error) {
    next(error);
  }
};

export const previewDexToken: RequestHandler = async (req, res, next) => {
  try {
    const tokenAddress = String(req.body?.tokenAddress ?? "");
    if (!tokenAddress) {
      res.status(400).json({ error: "tokenAddress is required." });
      return;
    }
    res.json(await notificationService.previewTokenAlert(tokenAddress));
  } catch (error) {
    next(error);
  }
};

export const sendDexAlert: RequestHandler = async (req, res, next) => {
  try {
    const tokenAddress = String(req.body?.tokenAddress ?? "");
    if (!tokenAddress) {
      res.status(400).json({ error: "tokenAddress is required." });
      return;
    }
    res.json(await notificationService.sendTokenAlert(tokenAddress));
  } catch (error) {
    next(error);
  }
};

export const getLiveStatus: RequestHandler = async (_req, res) => {
  let databaseConnected = false;
  try {
    await prisma.$queryRaw`select 1`;
    databaseConnected = true;
  } catch {
    databaseConnected = false;
  }

  const solanaRead = await getSolanaReadHealth();

  res.json({
    dexScreener: {
      websocket: dexScreenerWebSocket.status(),
      restHealthy: true
    },
    database: {
      connected: databaseConnected,
      provider: process.env.RAILWAY_ENVIRONMENT_ID || env.databaseUrl?.includes("railway")
        ? "railway-postgresql"
        : env.databaseUrl?.includes("neon.tech") ? "neon-postgresql" : "postgresql"
    },
    telegram: {
      configured: telegramClient.isConfigured(),
      enabled: env.telegramNotificationsEnabled
    },
    liveAlertWorker: {
      enabled: env.enableLiveAlertWorker
    },
    solanaWalletTracking: {
      enabled: env.enableSolanaWalletTracking,
      pollingFallback: {
        active: env.enableSolanaWalletTracking,
        configuredIntervalMs: env.walletTrackingPollIntervalMs,
        intervalMs: Math.max(env.walletTrackingPollIntervalMs, 15 * 60_000)
      },
      ...solanaRead
    }
  });
};
