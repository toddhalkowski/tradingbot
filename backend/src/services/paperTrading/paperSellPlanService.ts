import type { PaperTradingConfig } from "../../config/paperTradingConfig.js";
import { paperSellPlanRepository } from "../../db/repositories/paperSellPlanRepository.js";

export const paperSellPlanService = {
  create(positionId: string, config: PaperTradingConfig) {
    return paperSellPlanRepository.createForPosition(positionId, config);
  },
  get(positionId: string) {
    return paperSellPlanRepository.findForPosition(positionId);
  },
  markTakeProfitHit(positionId: string, level: 1 | 2 | 3) {
    return paperSellPlanRepository.markTakeProfitHit(positionId, level);
  }
};
