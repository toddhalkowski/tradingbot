import type { RequestHandler } from "express";
import { aiDecisionService } from "../services/aiDecisionService.js";

export const getAiDecisions: RequestHandler = (_req, res) => {
  res.json(aiDecisionService.getAiDecisions());
};
