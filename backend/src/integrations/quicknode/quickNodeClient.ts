import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";
import { isTemporaryHttpError, withRetry } from "../../utils/retry.js";
import type {
  QuickNodeCommitment,
  QuickNodeRpcResponse,
  QuickNodeSignatureInfo,
  QuickNodeTokenAccountsResult,
  QuickNodeTransaction
} from "./quickNodeTypes.js";

type RpcOptions = {
  timeoutMs?: number;
};

let rpcCounter = 0;

function configuredRpcUrl() {
  return env.quickNodeSolanaRpcUrl;
}

async function rpc<T>(method: string, params: unknown[] = [], options: RpcOptions = {}): Promise<T> {
  const rpcUrl = configuredRpcUrl();
  if (!rpcUrl) {
    throw new Error("QuickNode Solana RPC URL is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? env.quickNodeRequestTimeoutMs);

  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `quicknode-${++rpcCounter}`,
        method,
        params
      }),
      signal: controller.signal
    });

    const data = (await response.json().catch(() => ({}))) as QuickNodeRpcResponse<T>;
    if (!response.ok || data.error) {
      throw new Error(data.error?.message ?? `QuickNode RPC failed: ${response.status}`);
    }

    return data.result as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function retryRpc<T>(method: string, params: unknown[] = [], options: RpcOptions = {}) {
  const result = await withRetry(() => rpc<T>(method, params, options), {
    retries: env.quickNodeMaxRetries,
    delayMs: 250,
    shouldRetry: isTemporaryHttpError
  });
  return result.value;
}

export const quickNodeClient = {
  isConfigured() {
    return Boolean(env.quickNodeSolanaRpcUrl);
  },

  isWebSocketConfigured() {
    return Boolean(env.quickNodeSolanaWssUrl);
  },

  async getHealthStatus() {
    if (!this.isConfigured()) {
      return {
        configured: false,
        rpcOnline: false,
        websocketConfigured: this.isWebSocketConfigured(),
        message: "QuickNode RPC is not configured."
      };
    }

    const startedAt = Date.now();
    try {
      const slot = await retryRpc<number>("getSlot", [{ commitment: env.quickNodeCommitment }]);
      return {
        configured: true,
        rpcOnline: true,
        websocketConfigured: this.isWebSocketConfigured(),
        slot,
        latencyMs: Date.now() - startedAt
      };
    } catch (error) {
      logger.warn("QuickNode health check failed", { error: error instanceof Error ? error.message : "Unknown error" });
      return {
        configured: true,
        rpcOnline: false,
        websocketConfigured: this.isWebSocketConfigured(),
        message: error instanceof Error ? error.message : "QuickNode health check failed."
      };
    }
  },

  async getBalance(address: string) {
    const result = await retryRpc<{ value: number }>("getBalance", [address, { commitment: env.quickNodeCommitment }]);
    return result.value / 1_000_000_000;
  },

  async getTokenAccountsByOwner(address: string) {
    return retryRpc<QuickNodeTokenAccountsResult>("getTokenAccountsByOwner", [
      address,
      { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
      { encoding: "jsonParsed", commitment: env.quickNodeCommitment }
    ]);
  },

  async getSignaturesForAddress(
    address: string,
    options: { limit?: number; before?: string; until?: string; commitment?: QuickNodeCommitment } = {}
  ) {
    return retryRpc<QuickNodeSignatureInfo[]>("getSignaturesForAddress", [
      address,
      {
        limit: options.limit ?? env.quickNodeBackfillLimit,
        before: options.before,
        until: options.until,
        commitment: options.commitment ?? env.quickNodeCommitment
      }
    ]);
  },

  async getTransaction(signature: string) {
    return retryRpc<QuickNodeTransaction | null>("getTransaction", [
      signature,
      {
        encoding: "jsonParsed",
        commitment: env.quickNodeCommitment,
        maxSupportedTransactionVersion: 0
      }
    ]);
  }
};
