import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error instanceof Error ? error.message : "Unknown API error");
  res.status(500).json({
    error: "Something went wrong in the trading API.",
    detail: "No wallet connection or trade execution was called."
  });
};
