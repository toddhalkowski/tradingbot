import type { RequestHandler } from "express";
import { dashboardService } from "../services/dashboardService.js";

export const getDashboard: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await dashboardService.getDashboard());
  } catch (error) {
    next(error);
  }
};
