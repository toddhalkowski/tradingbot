import type { RequestHandler } from "express";
import { strategyLearningService } from "../services/learning/strategyLearningService.js";

export const getLearningStatus: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.status());
  } catch (error) {
    next(error);
  }
};

export const getLearningHealth: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.learningHealth());
  } catch (error) {
    next(error);
  }
};

export const getLearningPerformance: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.performance());
  } catch (error) {
    next(error);
  }
};

export const getTradeOutcomes: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.tradeOutcomes());
  } catch (error) {
    next(error);
  }
};

export const getFeaturePerformance: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.featurePerformance());
  } catch (error) {
    next(error);
  }
};

export const getWalletPerformance: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.walletPerformance());
  } catch (error) {
    next(error);
  }
};

export const getStrategySuggestions: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.suggestions());
  } catch (error) {
    next(error);
  }
};

export const getShadowExitPerformance: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.shadowExitPerformance());
  } catch (error) {
    next(error);
  }
};

export const getEntryRiskModels: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.entryRiskModels());
  } catch (error) {
    next(error);
  }
};

export const getStrategySuggestionDetail: RequestHandler = async (req, res, next) => {
  try {
    const suggestion = await strategyLearningService.suggestionDetail(String(req.params.id));
    if (!suggestion) {
      res.status(404).json({ error: "Strategy suggestion not found." });
      return;
    }
    res.json(suggestion);
  } catch (error) {
    next(error);
  }
};

export const startSuggestionShadowTest: RequestHandler = async (req, res, next) => {
  try {
    res.json(await strategyLearningService.startShadowTest(String(req.params.id)));
  } catch (error) {
    next(error);
  }
};

export const approveStrategySuggestion: RequestHandler = async (req, res, next) => {
  try {
    res.json(await strategyLearningService.approveSuggestion(String(req.params.id), String(req.body?.confirm ?? "")));
  } catch (error) {
    next(error);
  }
};

export const rejectStrategySuggestion: RequestHandler = async (req, res, next) => {
  try {
    res.json(await strategyLearningService.rejectSuggestion(String(req.params.id), req.body?.notes ?? null));
  } catch (error) {
    next(error);
  }
};

export const activateStrategyConfig: RequestHandler = async (req, res, next) => {
  try {
    res.json(await strategyLearningService.activateConfig(String(req.params.id), String(req.body?.confirm ?? "")));
  } catch (error) {
    next(error);
  }
};

export const rollbackStrategyConfig: RequestHandler = async (req, res, next) => {
  try {
    res.json(await strategyLearningService.rollbackConfig(String(req.params.id), String(req.body?.confirm ?? "")));
  } catch (error) {
    next(error);
  }
};

export const runLearning: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.run());
  } catch (error) {
    next(error);
  }
};

export const analyzePaperTrade: RequestHandler = async (req, res, next) => {
  try {
    res.json(await strategyLearningService.analyzeTrade(String(req.params.paperPositionId)));
  } catch (error) {
    next(error);
  }
};

export const getStrategyConfigs: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await strategyLearningService.configs());
  } catch (error) {
    next(error);
  }
};
