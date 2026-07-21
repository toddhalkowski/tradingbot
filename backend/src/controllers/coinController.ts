import type { RequestHandler } from "express";
import { coinService } from "../services/coinService.js";

export const getCoins: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await coinService.getCoins());
  } catch (error) {
    next(error);
  }
};

export const getCoinById: RequestHandler = async (req, res, next) => {
  try {
    const detail = await coinService.getCoinDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: "Coin not found in DEX Screener or mock data." });
      return;
    }
    res.json(detail);
  } catch (error) {
    next(error);
  }
};
