import type { RequestHandler } from "express";
import { buyStrategyService } from "../services/buyStrategy/buyStrategyService.js";

export const getBuySignals: RequestHandler = async (req, res, next) => {
  try {
    res.json(await buyStrategyService.list({
      recommendation: typeof req.query.recommendation === "string" ? req.query.recommendation : undefined,
      minScore: req.query.minScore ? Number(req.query.minScore) : undefined,
      setupType: typeof req.query.setupType === "string" ? req.query.setupType : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
      tokenAddress: typeof req.query.tokenAddress === "string" ? req.query.tokenAddress : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined
    }));
  } catch (error) {
    next(error);
  }
};

export const getBuySignalDetail: RequestHandler = async (req, res, next) => {
  try {
    const detail = await buyStrategyService.detail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: "Buy signal not found." });
      return;
    }
    res.json(detail);
  } catch (error) {
    next(error);
  }
};

export const evaluateBuySignalToken: RequestHandler = async (req, res, next) => {
  try {
    const tokenAddress = String(req.body?.tokenAddress ?? "");
    if (!tokenAddress) {
      res.status(400).json({ error: "tokenAddress is required." });
      return;
    }

    res.json(await buyStrategyService.evaluateToken({
      chainId: typeof req.body?.chainId === "string" ? req.body.chainId : "solana",
      tokenAddress,
      pairAddress: typeof req.body?.pairAddress === "string" ? req.body.pairAddress : undefined,
      persist: true
    }));
  } catch (error) {
    next(error);
  }
};

export const runBuyStrategy: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await buyStrategyService.runCurrentCandidates());
  } catch (error) {
    next(error);
  }
};

export const getBuyStrategyStatus: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await buyStrategyService.status());
  } catch (error) {
    next(error);
  }
};

export const updateBuyStrategyConfig: RequestHandler = async (req, res, next) => {
  try {
    res.json(buyStrategyService.updateConfig(req.body ?? {}));
  } catch (error) {
    next(error);
  }
};
