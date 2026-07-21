import { env } from "../config/env.js";
import { prisma } from "../db/client.js";

export type DatabaseHealth =
  | {
      ok: true;
      status: "connected";
    }
  | {
      ok: false;
      status: "error";
      message: string;
      code?: string;
    };

function normalizeDatabaseError(error: unknown): DatabaseHealth {
  if (error instanceof Error) {
    const maybeCode = "code" in error && typeof error.code === "string" ? error.code : undefined;

    return {
      ok: false,
      status: "error",
      message: error.message,
      code: maybeCode
    };
  }

  return {
    ok: false,
    status: "error",
    message: "Unknown PostgreSQL connection error."
  };
}

export const databaseService = {
  async verifyConnection(): Promise<DatabaseHealth> {
    if (!env.databaseUrl) {
      return {
        ok: false,
        status: "error",
        message: "DATABASE_URL is missing. Add your Neon PostgreSQL connection string to TradingBot/.env.local."
      };
    }

    try {
      await prisma.$queryRaw`SELECT 1`;
      return {
        ok: true,
        status: "connected"
      };
    } catch (error) {
      return normalizeDatabaseError(error);
    }
  },

  get client() {
    return prisma;
  }
};
