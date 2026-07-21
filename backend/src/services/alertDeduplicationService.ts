import { getAlertRuleConfig } from "../config/alertRules.js";
import { notificationRepository } from "../db/repositories/notificationRepository.js";
import { isWithinCooldown, markCooldown } from "../utils/rateLimit.js";

export const alertDeduplicationService = {
  key(chainId: string, pairAddress: string, alertType: string) {
    return `${chainId}:${pairAddress}:${alertType}`;
  },

  tokenKey(chainId: string, tokenAddress: string, alertType: string) {
    return `${chainId}:${tokenAddress}:${alertType}`;
  },

  async shouldSkip(chainId: string, pairAddress: string, alertType: string, tokenAddress?: string) {
    const rules = getAlertRuleConfig();
    const key = this.key(chainId, pairAddress, alertType);
    if (isWithinCooldown(key, rules.cooldownMinutes * 60_000)) {
      return { skip: true, reason: "memory_cache" };
    }

    if (tokenAddress) {
      const tokenKey = this.tokenKey(chainId, tokenAddress, alertType);
      if (isWithinCooldown(tokenKey, rules.cooldownMinutes * 60_000)) {
        return { skip: true, reason: "token_memory_cache" };
      }
    }

    const exists = await notificationRepository.hasRecentPairAlert(pairAddress, alertType, rules.cooldownMinutes);
    if (exists) {
      markCooldown(key);
      return { skip: true, reason: "database_cooldown" };
    }

    if (tokenAddress) {
      const tokenExists = await notificationRepository.hasRecentTokenAddressAlert(chainId, tokenAddress, alertType, rules.cooldownMinutes);
      if (tokenExists) {
        markCooldown(key);
        markCooldown(this.tokenKey(chainId, tokenAddress, alertType));
        return { skip: true, reason: "token_database_cooldown" };
      }
    }

    return { skip: false };
  },

  markSent(chainId: string, pairAddress: string, alertType: string, tokenAddress?: string) {
    markCooldown(this.key(chainId, pairAddress, alertType));
    if (tokenAddress) markCooldown(this.tokenKey(chainId, tokenAddress, alertType));
  }
};
