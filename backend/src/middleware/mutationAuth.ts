import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { env } from "../config/env.js";

function equalSecret(received: string, expected: string) {
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export const requireMutationAuth: RequestHandler = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (!env.apiMutationToken) {
    res.status(503).json({ error: "Mutating API operations are disabled until API_MUTATION_TOKEN is configured." });
    return;
  }
  const bearer = req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const apiKey = req.header("x-api-key") ?? "";
  if (!equalSecret(bearer || apiKey, env.apiMutationToken)) {
    res.status(401).json({ error: "A valid API mutation token is required." });
    return;
  }
  next();
};
