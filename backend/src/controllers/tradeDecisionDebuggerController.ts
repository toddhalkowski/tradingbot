import type { RequestHandler } from "express";
import { tradeDecisionDebuggerService } from "../services/tradeDecisionDebuggerService.js";

export const getTradeDecisionDebugger: RequestHandler = async (req, res, next) => {
  try {
    res.json(await tradeDecisionDebuggerService.list(req.query.limit ? Number(req.query.limit) : undefined));
  } catch (error) {
    next(error);
  }
};
