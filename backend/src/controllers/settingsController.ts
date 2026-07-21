import type { RequestHandler } from "express";
import { settingsService } from "../services/settingsService.js";

export const getSettings: RequestHandler = (_req, res) => {
  res.json(settingsService.getSettings());
};

export const updateSettings: RequestHandler = (req, res) => {
  const updated = settingsService.updateSettings(req.body);
  res.json(updated);
};
