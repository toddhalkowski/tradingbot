import type { RequestHandler } from "express";
import { notificationService } from "../services/notificationService.js";
import { alertMetricRepository } from "../db/repositories/alertMetricRepository.js";
import { tokenRepository } from "../db/repositories/tokenRepository.js";
import { notificationRepository } from "../db/repositories/notificationRepository.js";
import { pairRepository } from "../db/repositories/pairRepository.js";
import { env } from "../config/env.js";
import { neonClient } from "../db/neonClient.js";
import { dexScreenerWebSocket } from "../integrations/dexScreener/dexScreenerWebSocket.js";
import { telegramClient } from "../integrations/telegram/telegramClient.js";
import { getQuickNodeHealth } from "../integrations/quicknode/quickNodeHealth.js";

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
  let neonConnected = false;
  try {
    await neonClient.$queryRaw`select 1`;
    neonConnected = true;
  } catch {
    neonConnected = false;
  }

  const quickNode = await getQuickNodeHealth();

  res.json({
    dexScreener: {
      websocket: dexScreenerWebSocket.status(),
      restHealthy: true
    },
    neon: {
      connected: neonConnected
    },
    telegram: {
      configured: telegramClient.isConfigured(),
      enabled: env.telegramNotificationsEnabled
    },
    liveAlertWorker: {
      enabled: env.enableLiveAlertWorker
    },
    quickNodeWalletTracking: {
      enabled: env.enableQuickNodeWalletTracking,
      pollingFallback: {
        active: env.enableQuickNodeWalletTracking,
        intervalMs: env.walletTrackingPollIntervalMs
      },
      ...quickNode
    }
  });
};
