import { env } from "./env.js";

export type AlertRuleConfig = {
  chainId: string;
  cooldownMinutes: number;
  minLiquidityUsd: number;
  minVolume5mUsd: number;
  minVolume1hUsd: number;
  minMarketCapUsd: number;
  maxMarketCapUsd: number;
  min5mTxns: number;
  minBuySellRatio: number;
};

export function getAlertRuleConfig(): AlertRuleConfig {
  return {
    chainId: env.alertChainId,
    cooldownMinutes: env.alertCooldownMinutes,
    minLiquidityUsd: env.minLiquidityUsd,
    minVolume5mUsd: env.minVolume5mUsd,
    minVolume1hUsd: env.minVolume1hUsd,
    minMarketCapUsd: env.minMarketCapUsd,
    maxMarketCapUsd: env.maxMarketCapUsd,
    min5mTxns: env.min5mTxns,
    minBuySellRatio: env.minBuySellRatio
  };
}
