import { minutesAgo } from "../../utils/time.js";
import { neonClient } from "../neonClient.js";

export const notificationRepository = {
  async hasRecentAlert(tokenId: string, alertType: string, cooldownMinutes: number) {
    const alert = await neonClient.alert.findFirst({
      where: {
        tokenId,
        alertType,
        createdAt: {
          gte: minutesAgo(cooldownMinutes)
        }
      },
      select: { id: true }
    });
    return Boolean(alert);
  },

  async hasRecentPairAlert(pairAddress: string, alertType: string, cooldownMinutes: number) {
    const alert = await neonClient.alert.findFirst({
      where: {
        alertType,
        createdAt: {
          gte: minutesAgo(cooldownMinutes)
        },
        pair: {
          pairAddress
        }
      },
      select: { id: true }
    });
    return Boolean(alert);
  },

  async hasRecentTokenAddressAlert(chainId: string, tokenAddress: string, alertType: string, cooldownMinutes: number) {
    const alert = await neonClient.alert.findFirst({
      where: {
        alertType,
        createdAt: {
          gte: minutesAgo(cooldownMinutes)
        },
        token: {
          chainId,
          tokenAddress
        }
      },
      select: { id: true }
    });
    return Boolean(alert);
  },

  async createAlert(input: {
    tokenId: string;
    pairId: string;
    alertType: string;
    signalScore: number;
    recommendation: string;
    message: string;
    telegramMessageId?: string;
    telegramChatId?: string;
    sentAt?: Date;
    status: string;
    errorMessage?: string;
    retryCount: number;
  }) {
    return neonClient.alert.create({ data: input });
  },

  async latestAlerts(limit = 50) {
    return neonClient.alert.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        token: true,
        pair: true,
        metric: true
      }
    });
  }
};
