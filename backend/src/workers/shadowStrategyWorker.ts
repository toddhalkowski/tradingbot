import { shadowStrategyService } from "../services/learning/shadowStrategyService.js";

export async function runShadowStrategyWorkerOnce() {
  return shadowStrategyService.listResults();
}
