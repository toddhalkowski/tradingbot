import { getPaperTradingConfig } from "../../config/paperTradingConfig.js";
import { paperAccountRepository } from "../../db/repositories/paperAccountRepository.js";
import { paperPositionRepository } from "../../db/repositories/paperPositionRepository.js";
import { paperCapitalAdjustmentRepository } from "../../db/repositories/paperCapitalAdjustmentRepository.js";
import { V5_PAPER_ACCOUNT_NAME } from "../learning/v5StrategyConstants.js";

export const paperAccountService = {
  async getOrCreateDefaultAccount() {
    const config = getPaperTradingConfig();
    const account = await paperAccountRepository.getOrCreateActive({
      startingBalanceUsd: config.startingBalanceUsd,
      maxOpenPositions: config.maxOpenPositions,
      maxPositionUsd: config.maxPositionUsd,
      maxDailyBuys: config.maxDailyBuys,
      maxDailyLossUsd: config.maxDailyLossUsd,
      maxTotalExposureUsd: config.maxTotalExposureUsd
    });
    if (!account) throw new Error("Unable to create default paper account.");
    return (await paperAccountRepository.recalculate(account.id)) ?? account;
  },

  async getOrCreateV5Account() {
    const config = getPaperTradingConfig();
    const account = await paperAccountRepository.getOrCreateNamed(V5_PAPER_ACCOUNT_NAME, {
      startingBalanceUsd: 250,
      maxOpenPositions: config.maxOpenPositions,
      maxPositionUsd: Math.min(20, config.maxPositionUsd),
      maxDailyBuys: 0,
      maxDailyLossUsd: 0,
      maxTotalExposureUsd: Math.min(100, config.maxTotalExposureUsd)
    });
    return (await paperAccountRepository.recalculate(account.id)) ?? account;
  },

  async getOrCreateV8Account() {
    const config = getPaperTradingConfig();
    const account = await paperAccountRepository.getOrCreateNamed("V8 Optimized Paper Account", {
      startingBalanceUsd: 250,
      maxOpenPositions: 5,
      maxPositionUsd: Math.min(20, config.maxPositionUsd),
      maxDailyBuys: 0,
      maxDailyLossUsd: 0,
      maxTotalExposureUsd: Math.min(100, config.maxTotalExposureUsd)
    });
    return (await paperAccountRepository.recalculate(account.id)) ?? account;
  },

  async summary() {
    const account = await this.getOrCreateDefaultAccount();
    const [openPositions, closedPositions, funding] = await Promise.all([
      paperPositionRepository.listPaperTrading({ status: "open", limit: 500, paperAccountId: account.id }),
      paperPositionRepository.listPaperTrading({ status: "closed", limit: 500, paperAccountId: account.id }),
      paperCapitalAdjustmentRepository.summary(account.id)
    ]);
    const wins = closedPositions.filter((position) => position.realizedPnlUsd > 0).length;
    const totalClosed = closedPositions.length;
    const returns = closedPositions.map((position) => (
      position.initialPositionSizeUsd > 0
        ? (position.realizedPnlUsd / position.initialPositionSizeUsd) * 100
        : 0
    ));
    return {
      account,
      funding,
      openPositionCount: openPositions.length,
      closedPositionCount: closedPositions.length,
      winRate: totalClosed ? (wins / totalClosed) * 100 : 0,
      averageReturn: returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : 0,
      bestTrade: returns.length ? Math.max(...returns) : 0,
      worstTrade: returns.length ? Math.min(...returns) : 0,
      totalPnlUsd: account.realizedPnlUsd + account.unrealizedPnlUsd
    };
  },

  async replenishTo(targetCashUsd: number, reason: string) {
    const account = await this.getOrCreateDefaultAccount();
    return paperCapitalAdjustmentRepository.depositToTarget({ accountId: account.id, targetCashUsd, reason });
  },

  async reset() {
    const config = getPaperTradingConfig();
    const account = await this.getOrCreateDefaultAccount();
    return paperAccountRepository.reset(account.id, config.startingBalanceUsd);
  }
};
