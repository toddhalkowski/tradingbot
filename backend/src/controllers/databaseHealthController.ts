import type { RequestHandler } from "express";
import { databaseService } from "../services/databaseService.js";

export const getDatabaseHealth: RequestHandler = async (_req, res) => {
  const result = await databaseService.verifyConnection();

  if (result.ok) {
    res.json({ status: "connected" });
    return;
  }

  res.status(503).json({
    status: "error",
    message: result.message,
    code: result.code
  });
};
