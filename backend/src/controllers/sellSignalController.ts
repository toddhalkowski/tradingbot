import type { RequestHandler } from "express";
import { backtestRunRepository } from "../db/repositories/backtestRunRepository.js";
import { backtestSellStrategyService } from "../services/backtestSellStrategy.js";
import { sellSignalService } from "../services/sellSignalService.js";

export const previewSellSignal: RequestHandler = async (req, res, next) => {
  try {
    const positionId = typeof req.body?.positionId === "string" ? req.body.positionId : undefined;
    const tokenAddress = typeof req.body?.tokenAddress === "string" ? req.body.tokenAddress : undefined;
    const pairAddress = typeof req.body?.pairAddress === "string" ? req.body.pairAddress : undefined;

    if (!positionId && !tokenAddress && !pairAddress) {
      res.status(400).json({ error: "positionId, tokenAddress, or pairAddress is required." });
      return;
    }

    res.json(await sellSignalService.preview({ positionId, tokenAddress, pairAddress }));
  } catch (error) {
    next(error);
  }
};

export const getOpenPaperPositions: RequestHandler = async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 50), 200);
    res.json(await sellSignalService.listOpenPositionsWithSignals(limit));
  } catch (error) {
    next(error);
  }
};

export const runSellStrategyBacktest: RequestHandler = async (_req, res, next) => {
  try {
    const run = await backtestSellStrategyService.createAndRun();
    res.json(run);
  } catch (error) {
    next(error);
  }
};

export const getSellStrategyBacktest: RequestHandler = async (req, res, next) => {
  try {
    const run = await backtestRunRepository.findById(String(req.params.runId));
    if (!run) {
      res.status(404).json({ error: "Backtest run not found." });
      return;
    }
    res.json(run);
  } catch (error) {
    next(error);
  }
};

export const getSellSignalTelemetry: RequestHandler = async (_req, res, next) => {
  try {
    const latestBacktests = await backtestRunRepository.latest(5);
    res.json({
      ...(await sellSignalService.telemetry()),
      latestBacktests
    });
  } catch (error) {
    next(error);
  }
};
