import type { RequestHandler } from "express";
import { xNarrativeScannerService } from "../services/x/xNarrativeScannerService.js";

export const getXNarrativeStatus: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await xNarrativeScannerService.status());
  } catch (error) {
    next(error);
  }
};

export const getXNarratives: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await xNarrativeScannerService.narratives());
  } catch (error) {
    next(error);
  }
};

export const getXProfiles: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await xNarrativeScannerService.profiles());
  } catch (error) {
    next(error);
  }
};
