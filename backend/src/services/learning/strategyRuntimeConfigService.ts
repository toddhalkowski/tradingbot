import { createHash } from "node:crypto";
import { getBuyStrategyConfig, type BuyStrategyConfig } from "../../config/buyStrategyConfig.js";
import { getPaperTradingConfig, type PaperTradingConfig } from "../../config/paperTradingConfig.js";
import { strategyConfigVersionRepository } from "../../db/repositories/strategyConfigVersionRepository.js";

export type ResolvedStrategyRuntime = {
  buyStrategy: BuyStrategyConfig;
  paperTrading: PaperTradingConfig;
  strategyConfigVersionId: string;
  strategyVersion: number;
  strategyName: string;
  strategySource: string;
  strategyHash: string;
  learnedOverridesApplied: boolean;
  hardSafetyLimits: Record<string, number | boolean>;
};

type ActiveStrategyInput = {
  id: string;
  version: number;
  name: string;
  source: string;
  configJson: Record<string, unknown>;
};

const CACHE_MS = 15_000;
let cached: { expiresAt: number; value: ResolvedStrategyRuntime } | null = null;

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function mergeKnown<T extends Record<string, unknown>>(base: T, candidate: unknown) {
  if (!candidate || typeof candidate !== "object") return { ...base };
  const merged = { ...base };
  for (const key of Object.keys(base)) {
    const value = (candidate as Record<string, unknown>)[key];
    if (typeof base[key] === "number" && finiteNumber(value)) merged[key as keyof T] = value as T[keyof T];
    if (typeof base[key] === "boolean" && typeof value === "boolean") merged[key as keyof T] = value as T[keyof T];
  }
  return merged;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function applyHardSafetyLimits(buy: BuyStrategyConfig, paper: PaperTradingConfig) {
  const safeBuy: BuyStrategyConfig = {
    ...buy,
    realAutoBuyEnabled: false,
    maxPositionUsd: Math.min(20, Math.max(1, buy.maxPositionUsd)),
    basePositionUsd: Math.min(20, Math.max(1, buy.basePositionUsd)),
    minPositionUsd: Math.min(20, Math.max(1, buy.minPositionUsd)),
    minLiquidityUsd: Math.max(10_000, buy.minLiquidityUsd),
    minMarketCapUsd: Math.max(75_000, buy.minMarketCapUsd),
    maxOpenPositions: Math.min(20, Math.max(1, Math.floor(buy.maxOpenPositions))),
    defaultStopLossPercent: Math.min(-1, buy.defaultStopLossPercent)
  };
  const safePaper: PaperTradingConfig = {
    ...paper,
    realTradingEnabled: false,
    realAutoBuyEnabled: false,
    realAutoSellEnabled: false,
    maxPositionUsd: Math.min(20, Math.max(1, paper.maxPositionUsd)),
    basePositionUsd: Math.min(20, Math.max(1, paper.basePositionUsd)),
    minPositionUsd: Math.min(20, Math.max(1, paper.minPositionUsd)),
    minLiquidityUsd: Math.max(10_000, paper.minLiquidityUsd),
    minBuyScore: Math.min(90, Math.max(60, Math.floor(paper.minBuyScore))),
    stopLossPercent: Math.min(-1, paper.stopLossPercent),
    emergencyStopPercent: Math.min(-1, paper.emergencyStopPercent)
  };
  return { buy: safeBuy, paper: safePaper };
}

export function resolveStrategyRuntimeConfig(input: {
  active: ActiveStrategyInput;
  environmentBuy: BuyStrategyConfig;
  environmentPaper: PaperTradingConfig;
}): ResolvedStrategyRuntime {
  const { active, environmentBuy, environmentPaper } = input;
  const explicitOverrides = active.configJson.runtimeOverrides as Record<string, unknown> | undefined;
  const learnedConfig = active.source.startsWith("learning") || Boolean(explicitOverrides);
  const buyCandidate = explicitOverrides?.buyStrategy ?? (learnedConfig ? active.configJson.buyStrategy : null);
  const paperCandidate = explicitOverrides?.paperTrading ?? (learnedConfig ? active.configJson.paperTrading : null);
  const mergedBuy = mergeKnown(environmentBuy as unknown as Record<string, unknown>, buyCandidate) as unknown as BuyStrategyConfig;
  const mergedPaper = mergeKnown(environmentPaper as unknown as Record<string, unknown>, paperCandidate) as unknown as PaperTradingConfig;
  const safe = applyHardSafetyLimits(mergedBuy, mergedPaper);
  const hardSafetyLimits = {
    realTradingEnabled: false,
    maximumPositionUsd: 20,
    minimumLiquidityUsd: 10_000,
    minimumMarketCapUsd: 75_000,
    maximumOpenPositions: 20,
    stopLossMustRemainNegative: true
  };
  const hashPayload = {
    strategyConfigVersionId: active.id,
    strategyVersion: active.version,
    buyStrategy: safe.buy,
    paperTrading: safe.paper,
    hardSafetyLimits
  };
  return {
    buyStrategy: safe.buy,
    paperTrading: safe.paper,
    strategyConfigVersionId: active.id,
    strategyVersion: active.version,
    strategyName: active.name,
    strategySource: active.source,
    strategyHash: createHash("sha256").update(canonical(hashPayload)).digest("hex"),
    learnedOverridesApplied: learnedConfig,
    hardSafetyLimits
  };
}

export const strategyRuntimeConfigService = {
  async resolve(force = false): Promise<ResolvedStrategyRuntime> {
    if (!force && cached && cached.expiresAt > Date.now()) return cached.value;
    const active = await strategyConfigVersionRepository.ensureActiveDefault();
    const environmentBuy = getBuyStrategyConfig();
    const environmentPaper = getPaperTradingConfig();
    const value = resolveStrategyRuntimeConfig({ active, environmentBuy, environmentPaper });
    cached = { expiresAt: Date.now() + CACHE_MS, value };
    return value;
  },

  async resolveForConfig(strategyConfigVersionId: string): Promise<ResolvedStrategyRuntime> {
    const selected = await strategyConfigVersionRepository.getById(strategyConfigVersionId);
    if (!selected) throw new Error(`Strategy configuration ${strategyConfigVersionId} was not found.`);
    return resolveStrategyRuntimeConfig({
      active: selected,
      environmentBuy: getBuyStrategyConfig(),
      environmentPaper: getPaperTradingConfig()
    });
  },

  invalidate() {
    cached = null;
  }
};
