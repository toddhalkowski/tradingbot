import type { RequestHandler } from "express";
import { portfolioService } from "../services/portfolioService.js";

export const getPortfolio: RequestHandler = async (req, res, next) => {
  try {
    const requested = String(req.query.cohort ?? "current");
    const cohort = requested === "previous" || requested === "all" ? requested : "current";
    res.json(await portfolioService.getPortfolio(cohort));
  } catch (error) {
    next(error);
  }
};
