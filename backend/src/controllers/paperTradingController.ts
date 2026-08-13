import type { RequestHandler } from "express";
import { paperTradingService } from "../services/paperTrading/paperTradingService.js";
import { paperTradeNotificationService } from "../services/paperTrading/paperTradeNotificationService.js";
import { executionQuoteCalibrationService } from "../services/paperTrading/executionQuoteCalibrationService.js";
import { v5LiquidityCollapseResearchService } from "../services/learning/v5LiquidityCollapseResearchService.js";

export const getPaperTradingStatus: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await paperTradingService.status());
  } catch (error) {
    next(error);
  }
};

export const getExecutionQuoteCalibration: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await executionQuoteCalibrationService.summary());
  } catch (error) {
    next(error);
  }
};

export const getV5LiquidityCollapseResearch: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await v5LiquidityCollapseResearchService.summary());
  } catch (error) {
    next(error);
  }
};

export const getPaperTradingAccount: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await paperTradingService.account());
  } catch (error) {
    next(error);
  }
};

export const getPaperOrders: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await paperTradingService.orders());
  } catch (error) {
    next(error);
  }
};

export const getPaperPositions: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await paperTradingService.positions());
  } catch (error) {
    next(error);
  }
};

export const getPaperPositionDetail: RequestHandler = async (req, res, next) => {
  try {
    res.json(await paperTradingService.positionDetail(String(req.params.id)));
  } catch (error) {
    next(error);
  }
};

export const getPaperEvents: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await paperTradingService.events());
  } catch (error) {
    next(error);
  }
};

export const resetPaperTrading: RequestHandler = async (req, res, next) => {
  try {
    res.json(await paperTradingService.reset(req.body?.confirm));
  } catch (error) {
    next(error);
  }
};

export const processPaperBuySignal: RequestHandler = async (req, res, next) => {
  try {
    res.json(await paperTradingService.processBuySignal(String(req.params.buySignalId)));
  } catch (error) {
    next(error);
  }
};

export const checkPaperPosition: RequestHandler = async (req, res, next) => {
  try {
    res.json(await paperTradingService.checkPosition(String(req.params.id)));
  } catch (error) {
    next(error);
  }
};

export const closePaperPosition: RequestHandler = async (req, res, next) => {
  try {
    res.json(await paperTradingService.closePosition(String(req.params.id)));
  } catch (error) {
    next(error);
  }
};

export const sendPaperTestNotification: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await paperTradeNotificationService.sendPaperBuyFilled({
      strategyLane: "V3",
      tokenSymbol: "PAPER",
      tokenName: "Paper Test Token",
      tokenAddress: "PaperTest111111111111111111111111111111111",
      dexScreenerUrl: "https://dexscreener.com/solana",
      sizeUsd: 10,
      fillPriceUsd: 0.00001234,
      tokenAmount: 810_372,
      recommendation: "BUY_NOW",
      buyScore: 93,
      setupType: "SMART_WALLET_CONFIRMATION",
      marketCap: 420_000,
      liquidityUsd: 52_000,
      volume1h: 31_000,
      stopLossPercent: -30,
      tp1Multiple: 2,
      tp1SellPercent: 40,
      tp2Multiple: 3,
      tp2SellPercent: 30,
      tp3Multiple: 5,
      tp3SellPercent: 20,
      moonbagPercent: 10
    }));
  } catch (error) {
    next(error);
  }
};
