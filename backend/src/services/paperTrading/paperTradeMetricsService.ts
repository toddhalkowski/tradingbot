import { paperAccountService } from "./paperAccountService.js";
import { paperTradeMetricsRepository } from "../../db/repositories/paperTradeMetricsRepository.js";

export const paperTradeMetricsService = {
  async refreshToday() {
    const { account } = await paperAccountService.summary();
    await paperTradeMetricsRepository.upsertToday(account.id);
    return paperAccountService.summary();
  }
};
