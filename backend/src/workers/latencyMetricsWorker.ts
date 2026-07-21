import { alertMetricRepository } from "../db/repositories/alertMetricRepository.js";

export const latencyMetricsWorker = {
  summary() {
    return alertMetricRepository.summary(100);
  }
};
