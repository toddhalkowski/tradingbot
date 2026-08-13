import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { apiRouter } from "./routes/index.js";
import { errorHandler } from "./middleware/errorHandler.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.frontendOrigin, credentials: false }));
  app.use(express.json());
  app.use(morgan("dev"));

  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      mode: env.phase,
      runtimePaused: env.pauseTradingRuntime,
      databaseBackend: process.env.RAILWAY_ENVIRONMENT_ID || env.databaseUrl?.includes("railway")
        ? "railway"
        : env.databaseUrl?.includes("neon.tech")
          ? "neon"
          : "unknown",
      message: "Trading API is running. Coin data is stored in PostgreSQL and refreshed from DEX Screener."
    });
  });

  app.use("/api", apiRouter);
  app.use(errorHandler);

  return app;
}
