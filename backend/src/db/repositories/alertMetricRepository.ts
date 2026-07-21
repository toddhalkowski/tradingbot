import { neonClient } from "../neonClient.js";

export type AlertMetricInput = {
  alertId?: string;
  tokenAddress: string;
  pairAddress: string;
  enrichmentMs: number;
  scoringMs: number;
  telegramMs: number;
  dbSaveMs: number;
  totalToTelegramMs: number;
  totalPipelineMs: number;
  telegramFailed: boolean;
  retryCount: number;
};

function percentile(values: number[], percentileValue: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((percentileValue / 100) * sorted.length) - 1);
  return sorted[index] ?? 0;
}

export const alertMetricRepository = {
  async create(input: AlertMetricInput) {
    return neonClient.alertMetric.create({ data: input });
  },

  async summary(limit = 100) {
    const metrics = await neonClient.alertMetric.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        alert: {
          include: {
            token: true,
            pair: true
          }
        }
      }
    });

    const telegramLatencies = metrics.map((metric) => metric.telegramMs);
    const totalToTelegram = metrics.map((metric) => metric.totalToTelegramMs);
    const averageTelegramSendLatency =
      telegramLatencies.length > 0 ? Math.round(telegramLatencies.reduce((sum, value) => sum + value, 0) / telegramLatencies.length) : 0;

    return {
      averageTelegramSendLatency,
      p50TotalTimeToTelegram: percentile(totalToTelegram, 50),
      p95TotalTimeToTelegram: percentile(totalToTelegram, 95),
      failureCount: metrics.filter((metric) => metric.telegramFailed).length,
      retryCount: metrics.reduce((sum, metric) => sum + metric.retryCount, 0),
      slowestRecentAlerts: [...metrics]
        .sort((a, b) => b.totalToTelegramMs - a.totalToTelegramMs)
        .slice(0, 10)
        .map((metric) => ({
          id: metric.id,
          token: metric.alert?.token.symbol ?? metric.tokenAddress,
          pairAddress: metric.pairAddress,
          totalToTelegramMs: metric.totalToTelegramMs,
          telegramMs: metric.telegramMs,
          enrichmentMs: metric.enrichmentMs,
          dbSaveMs: metric.dbSaveMs,
          createdAt: metric.createdAt
        }))
    };
  }
};
