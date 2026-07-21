import type { RequestHandler } from "express";
import { portfolioService } from "../services/portfolioService.js";

export const getPortfolio: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await portfolioService.getPortfolio());
  } catch (error) {
    next(error);
  }
};
