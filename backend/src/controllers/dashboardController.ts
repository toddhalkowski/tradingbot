import type { RequestHandler } from "express";
import { dashboardService } from "../services/dashboardService.js";
import { candidatePoolService } from "../services/candidatePoolService.js";

export const getDashboard: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await dashboardService.getDashboard());
  } catch (error) {
    next(error);
  }
};

export const getCandidatePoolDashboard: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await candidatePoolService.dashboard());
  } catch (error) {
    next(error);
  }
};
