import { env } from "../../config/env.js";
import { isValidSolanaAddress } from "../../utils/solanaAddress.js";
import type { SolanaTrackerHealth, SolanaTrackerTokenRisk, SolanaTrackerWalletCandidate } from "./solanaTrackerTypes.js";
import { runtimeSafetyService } from "../../services/runtimeSafetyService.js";

type RequestOptions = {
  timeoutMs?: number;
};

function configured() {
  return Boolean(env.solanaTrackerApiKey);
}

function enabled() {
  return env.solanaTrackerEnabled && configured();
}

async function fetchJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!configured()) throw new Error("SolanaTracker API key is not configured.");
  const reserved = await runtimeSafetyService.reserveProviderRequest(
    "solanatracker",
    Math.max(0, Math.floor(env.solanaTrackerMaxRequestsPerDay))
  );
  if (!reserved) throw new Error("SolanaTracker daily request budget exhausted.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? env.solanaTrackerTimeoutMs);
  try {
    const response = await fetch(`${env.solanaTrackerApiBaseUrl}${path}`, {
      headers: {
        accept: "application/json",
        "x-api-key": env.solanaTrackerApiKey as string
      },
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`SolanaTracker request failed: ${response.status}`);
    }
    return data as T;
  } catch (error) {
    await runtimeSafetyService.providerError("solanatracker", error).catch(() => undefined);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const object = asObject(value);
  for (const key of ["data", "traders", "wallets", "buyers", "items", "results"]) {
    const nested = object[key];
    if (Array.isArray(nested)) return nested;
  }
  return [];
}

function numberFrom(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function stringFrom(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function walletFrom(row: Record<string, unknown>) {
  const nestedWallet = asObject(row.wallet);
  const nestedOwner = asObject(row.owner);
  const nestedTrader = asObject(row.trader);
  return stringFrom(
    row.wallet,
    row.walletAddress,
    row.address,
    row.owner,
    row.trader,
    row.account,
    nestedWallet.address,
    nestedWallet.wallet,
    nestedOwner.address,
    nestedOwner.wallet,
    nestedTrader.address,
    nestedTrader.wallet
  );
}

function normalizeWalletCandidate(rowInput: unknown, source: string): SolanaTrackerWalletCandidate | null {
  const row = asObject(rowInput);
  const pnl = asObject(row.pnl);
  const walletPnl = asObject(pnl.wallet);
  const tokenPnl = asObject(pnl.token);
  const stats = asObject(row.stats);
  const summary = asObject(row.summary);
  const wallet = walletFrom(row);
  if (!wallet || !isValidSolanaAddress(wallet)) return null;
  const pnlUsd = numberFrom(row.pnlUsd, row.realizedPnl, row.totalPnl, row.profit, row.profitUsd, walletPnl.pnl, walletPnl.realized, walletPnl.total, tokenPnl.pnl);
  const roiPercent = numberFrom(row.roi, row.roiPercent, row.averageRoi, row.avgRoi, walletPnl.roi, stats.roi, summary.roi);
  const winRate = numberFrom(row.winRate, row.winrate, row.win_rate, walletPnl.winRate, stats.winRate, summary.winRate);
  const tradeCount = numberFrom(row.trades, row.tradeCount, row.totalTrades, row.transactions, row.txCount, walletPnl.trades, stats.trades, summary.trades);
  const scoreHint = Math.max(
    0,
    Math.min(100, Math.round(
      (pnlUsd && pnlUsd > 0 ? Math.min(35, pnlUsd / 100) : 0) +
      (roiPercent && roiPercent > 0 ? Math.min(25, roiPercent / 4) : 0) +
      (winRate ? Math.min(20, winRate / 3) : 0) +
      (tradeCount ? Math.min(20, tradeCount * 2) : 0)
    ))
  );
  return { wallet, source, scoreHint, pnlUsd, roiPercent, winRate, tradeCount, raw: rowInput };
}

function uniqueWallets(rows: SolanaTrackerWalletCandidate[]) {
  const byWallet = new Map<string, SolanaTrackerWalletCandidate>();
  for (const row of rows) {
    const key = row.wallet.toLowerCase();
    const current = byWallet.get(key);
    if (!current || row.scoreHint > current.scoreHint) byWallet.set(key, row);
  }
  return Array.from(byWallet.values()).sort((a, b) => b.scoreHint - a.scoreHint);
}

function normalizeRisk(data: unknown): SolanaTrackerTokenRisk {
  const object = asObject(data);
  const risk = asObject(object.risk ?? object.riskData ?? object.security);
  const holders = asObject(object.holders);
  const creator = asObject(object.creator ?? object.deployer ?? risk.creator);
  const insiders = asObject(object.insiders ?? object.connectedWallets ?? risk.insiders);
  const rawRisks = asArray(risk.risks ?? object.risks);
  const risks = rawRisks.map((item) => {
    const riskItem = asObject(item);
    return stringFrom(riskItem.name, riskItem.type, riskItem.description, item) ?? null;
  }).filter((item): item is string => Boolean(item));
  const creatorHoldingPercent = numberFrom(
    creator.percentage, creator.percent, creator.holdingPercent,
    risk.creatorPercentage, risk.creatorHoldingPercent, object.creatorHoldingPercent
  );
  const connectedWalletCount = numberFrom(
    insiders.count, insiders.walletCount, risk.connectedWalletCount,
    risk.insiderWalletCount, object.connectedWalletCount
  );
  const connectedWalletPercent = numberFrom(
    insiders.percentage, insiders.percent, insiders.totalPercent,
    risk.connectedWalletPercent, risk.insiderPercentage, object.connectedWalletPercent
  );
  const creatorWarning = risks.some((item) => /creator|deployer/i.test(item));
  const connectedWarning = risks.some((item) => /connected|insider|bundle|cluster|funded/i.test(item));
  return {
    riskScore: numberFrom(risk.score, risk.riskScore, object.riskScore),
    rugged: typeof risk.rugged === "boolean" ? risk.rugged : typeof object.rugged === "boolean" ? object.rugged : null,
    risks,
    holderCount: numberFrom(holders.total, holders.count, object.holderCount),
    topHolderPercent: numberFrom(risk.topHolderPercentage, risk.topHolderPercent, object.topHolderPercent),
    creatorAddress: stringFrom(creator.address, creator.wallet, object.creatorAddress, object.deployerAddress),
    creatorHoldingPercent,
    creatorRisk: creatorWarning || (creatorHoldingPercent ?? 0) >= 10
      ? "HIGH"
      : (creatorHoldingPercent ?? 0) >= 5
        ? "ELEVATED"
        : creatorHoldingPercent !== null ? "LOW" : "UNKNOWN",
    connectedWalletCount,
    connectedWalletPercent,
    connectedWalletRisk: connectedWarning || (connectedWalletPercent ?? 0) >= 20 || (connectedWalletCount ?? 0) >= 8
      ? "HIGH"
      : (connectedWalletPercent ?? 0) >= 10 || (connectedWalletCount ?? 0) >= 4
        ? "ELEVATED"
        : connectedWalletCount !== null || connectedWalletPercent !== null ? "LOW" : "UNKNOWN",
    raw: data
  };
}

export const solanaTrackerClient = {
  isConfigured: configured,
  isEnabled: enabled,

  async getHealthStatus(): Promise<SolanaTrackerHealth> {
    if (!configured()) return { configured: false, enabled: env.solanaTrackerEnabled, online: false, message: "SolanaTracker API key is not configured." };
    if (!env.solanaTrackerEnabled) return { configured: true, enabled: false, online: false, message: "SolanaTracker integration is disabled." };
    return {
      configured: true,
      enabled: true,
      online: true,
      message: "Configured. Live health probes are disabled to protect the SolanaTracker request budget."
    };
  },

  async getTokenInfo(tokenAddress: string) {
    return fetchJson<unknown>(`/tokens/${encodeURIComponent(tokenAddress)}`);
  },

  async getTokenRisk(tokenAddress: string) {
    const data = await this.getTokenInfo(tokenAddress);
    return normalizeRisk(data);
  },

  async getFirstBuyers(tokenAddress: string) {
    const data = await fetchJson<unknown>(`/v2/pnl/tokens/${encodeURIComponent(tokenAddress)}/first-buyers?limit=${encodeURIComponent(String(env.solanaTrackerWalletsPerToken))}`);
    return uniqueWallets(asArray(data).map((row) => normalizeWalletCandidate(row, "solanatracker_first_buyers")).filter((row): row is SolanaTrackerWalletCandidate => Boolean(row)));
  },

  async getTopTraders(tokenAddress: string) {
    const data = await fetchJson<unknown>(`/v2/pnl/tokens/${encodeURIComponent(tokenAddress)}/traders?limit=${encodeURIComponent(String(env.solanaTrackerWalletsPerToken))}&sort=roi&direction=desc`);
    return uniqueWallets(asArray(data).map((row) => normalizeWalletCandidate(row, "solanatracker_top_traders")).filter((row): row is SolanaTrackerWalletCandidate => Boolean(row)));
  },

  async getPnlTraders(tokenAddress: string) {
    const data = await fetchJson<unknown>(`/v2/pnl/tokens/${encodeURIComponent(tokenAddress)}/traders?limit=${encodeURIComponent(String(env.solanaTrackerWalletsPerToken))}&sort=pnl&direction=desc`);
    return uniqueWallets(asArray(data).map((row) => normalizeWalletCandidate(row, "solanatracker_pnl_traders")).filter((row): row is SolanaTrackerWalletCandidate => Boolean(row)));
  },

  async getWalletCandidatesForToken(tokenAddress: string, limit = env.solanaTrackerWalletsPerToken) {
    if (!enabled()) return [];
    const results = await Promise.allSettled([
      this.getFirstBuyers(tokenAddress),
      this.getTopTraders(tokenAddress)
    ]);
    return uniqueWallets(results.flatMap((result) => result.status === "fulfilled" ? result.value : [])).slice(0, limit);
  }
};
