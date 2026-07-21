import type { RequestHandler } from "express";
import { dexScreenerService } from "../services/dexScreenerService.js";

export const getMarketData: RequestHandler = async (_req, res) => {
  try {
    res.json(await dexScreenerService.getMarketData());
  } catch (error) {
    const warning = error instanceof Error ? error.message : "DEX Screener market data unavailable";
    res.json(dexScreenerService.fallbackMarketData(warning));
  }
};

export const searchMarketPairs: RequestHandler = async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q : "solana meme";
  try {
    const pairs = await dexScreenerService.searchPairs(query);
    res.json({ dataSource: "dexscreener", query, pairs });
  } catch (error) {
    const warning = error instanceof Error ? error.message : "DEX Screener search unavailable";
    res.status(502).json({ dataSource: "dexscreener", query, pairs: [], warning });
  }
};
