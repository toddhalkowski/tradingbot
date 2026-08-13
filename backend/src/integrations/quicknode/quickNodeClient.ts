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
import { runtimeSafetyService } from "../../services/runtimeSafetyService.js";
import type { ProviderRequestPriority } from "../../services/runtimeSafetyService.js";
import {
  recordHeliusRateLimit,
  recordHeliusSuccess,
  waitForHeliusRequestSlot
} from "../solanaRead/heliusRequestGovernor.js";

type RpcOptions = {
  timeoutMs?: number;
  priority?: ProviderRequestPriority;
};

export class ProviderBudgetBlockedError extends Error {
  constructor(provider: string) {
    super(`${provider} internal daily credit allocation blocked this request.`);
    this.name = "ProviderBudgetBlockedError";
  }
}

class ProviderHttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "ProviderHttpError";
  }
}

// Helius standard JSON-RPC methods currently use the base credit weight. Keep
// this explicit so higher-cost DAS/enhanced methods cannot silently count as 1.
const estimatedCreditsByMethod: Record<string, number> = {
  getSlot: 1, getBalance: 1, getTokenAccountsByOwner: 1,
  getSignaturesForAddress: 1, getTransaction: 1, getTokenSupply: 1,
  getTokenLargestAccounts: 1, getMultipleAccounts: 1, getAccountInfo: 1
};

let rpcCounter = 0;

function configuredRpcUrl() {
  if (!env.enableSolanaReadRpc) return undefined;
  const heliusRpcUrl = env.heliusApiKey
    ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(env.heliusApiKey)}`
    : undefined;
  return heliusRpcUrl ?? env.solanaReadRpcUrl ??
    (env.enableQuickNodeRpc ? env.quickNodeSolanaRpcUrl : undefined);
}

function providerName() {
  if (env.heliusApiKey) return "helius";
  if (env.solanaReadRpcUrl) return "solana-read-rpc";
  if (env.enableQuickNodeRpc && env.quickNodeSolanaRpcUrl) return "quicknode";
  return "solana-read-rpc";
}

async function rpc<T>(method: string, params: unknown[] = [], options: RpcOptions = {}): Promise<T> {
  const rpcUrl = configuredRpcUrl();
  if (!rpcUrl) {
    throw new Error("A Solana read RPC URL is not configured.");
  }

  const controller = new AbortController();
  let timeout: NodeJS.Timeout | undefined;

  try {
    const provider = providerName();
    const dailyLimit = provider === "helius" ? env.heliusMaxRpcRequestsPerDay : env.quickNodeMaxRequestsPerDay;
    const reserved = await runtimeSafetyService.reserveProviderRequest(provider, dailyLimit, options.priority, {
      method,
      estimatedCredits: estimatedCreditsByMethod[method] ?? 1
    });
    if (!reserved) throw new ProviderBudgetBlockedError(provider);
    if (provider === "helius") await waitForHeliusRequestSlot();
    timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? env.quickNodeRequestTimeoutMs);
    const startedAt = Date.now();
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `solana-read-${++rpcCounter}`,
        method,
        params
      }),
      signal: controller.signal
    });

    const data = (await response.json().catch(() => ({}))) as QuickNodeRpcResponse<T>;
    if (!response.ok || data.error) {
      if (provider === "helius" && response.status === 429) {
        const cooldown = recordHeliusRateLimit(response.headers.get("retry-after"));
        throw new ProviderHttpError(429,
          `Solana read RPC rate limited: 429; cooldown ${cooldown.cooldownMs}ms`);
      }
      throw new ProviderHttpError(response.status,
        data.error?.message ?? `Solana read RPC failed: ${response.status}`);
    }

    if (provider === "helius") recordHeliusSuccess();
    await runtimeSafetyService.providerSuccess(provider, Date.now() - startedAt).catch(() => undefined);
    return data.result as T;
  } catch (error) {
    if (error instanceof ProviderHttpError && error.status === 429) {
      await runtimeSafetyService.providerRateLimited(providerName(), error).catch(() => undefined);
    } else if (!(error instanceof ProviderBudgetBlockedError)) {
      await runtimeSafetyService.providerError(providerName(), error).catch(() => undefined);
    }
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function retryRpc<T>(method: string, params: unknown[] = [], options: RpcOptions = {}) {
  const result = await withRetry(() => rpc<T>(method, params, options), {
    retries: env.quickNodeMaxRetries,
    delayMs: 250,
    shouldRetry: (error) => !(error instanceof ProviderBudgetBlockedError) && isTemporaryHttpError(error)
  });
  return result.value;
}

export const quickNodeClient = {
  providerName() {
    return providerName();
  },

  isConfigured() {
    return Boolean(configuredRpcUrl());
  },

  isWebSocketConfigured() {
    return env.enableSolanaReadWebSocket && Boolean(
      env.heliusApiKey || env.solanaReadWssUrl ||
      (env.enableQuickNodeRpc && env.quickNodeSolanaWssUrl)
    );
  },

  async getHealthStatus() {
    if (!this.isConfigured()) {
      return {
        configured: false,
        rpcOnline: false,
        websocketConfigured: this.isWebSocketConfigured(),
        message: "Solana read RPC is not configured."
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
      logger.warn("Solana read-provider health check failed", { error: error instanceof Error ? error.message : "Unknown error" });
      return {
        configured: true,
        rpcOnline: false,
        websocketConfigured: this.isWebSocketConfigured(),
        message: error instanceof Error ? error.message : "Solana read-provider health check failed."
      };
    }
  },

  async getBalance(address: string, options: { priority?: ProviderRequestPriority } = {}) {
    const result = await retryRpc<{ value: number }>("getBalance", [address, { commitment: env.quickNodeCommitment }], options);
    return result.value / 1_000_000_000;
  },

  async getTokenAccountsByOwner(address: string, options: { priority?: ProviderRequestPriority } = {}) {
    return retryRpc<QuickNodeTokenAccountsResult>("getTokenAccountsByOwner", [
      address,
      { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
      { encoding: "jsonParsed", commitment: env.quickNodeCommitment }
    ], options);
  },

  async getSignaturesForAddress(
    address: string,
    options: { limit?: number; before?: string; until?: string; commitment?: QuickNodeCommitment; priority?: ProviderRequestPriority } = {}
  ) {
    return retryRpc<QuickNodeSignatureInfo[]>("getSignaturesForAddress", [
      address,
      {
        limit: options.limit ?? env.quickNodeBackfillLimit,
        before: options.before,
        until: options.until,
        commitment: options.commitment ?? env.quickNodeCommitment
      }
    ], { priority: options.priority });
  },

  async getTransaction(signature: string, options: { priority?: ProviderRequestPriority } = {}) {
    return retryRpc<QuickNodeTransaction | null>("getTransaction", [
      signature,
      {
        encoding: "jsonParsed",
        commitment: env.quickNodeCommitment,
        maxSupportedTransactionVersion: 0
      }
    ], { priority: options.priority });
  },

  async getTokenSupply(mintAddress: string, options: { priority?: ProviderRequestPriority } = {}) {
    return retryRpc<{ value: { amount: string; decimals: number; uiAmount: number | null } }>(
      "getTokenSupply",
      [mintAddress, { commitment: env.quickNodeCommitment }], options
    );
  },

  async getTokenLargestAccounts(mintAddress: string, options: { priority?: ProviderRequestPriority } = {}) {
    return retryRpc<{ value: Array<{ address: string; amount: string; decimals: number; uiAmount: number | null }> }>(
      "getTokenLargestAccounts",
      [mintAddress, { commitment: env.quickNodeCommitment }], options
    );
  },

  async getMultipleParsedAccounts(addresses: string[], options: { priority?: ProviderRequestPriority } = {}) {
    return retryRpc<{ value: Array<Record<string, unknown> | null> }>(
      "getMultipleAccounts",
      [addresses, { encoding: "jsonParsed", commitment: env.quickNodeCommitment }], options
    );
  },

  async getParsedAccount(address: string, options: { priority?: ProviderRequestPriority } = {}) {
    return retryRpc<{ value: Record<string, unknown> | null }>(
      "getAccountInfo",
      [address, { encoding: "jsonParsed", commitment: env.quickNodeCommitment }], options
    );
  }
};
