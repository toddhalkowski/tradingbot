import { walletEventRepository } from "../db/repositories/walletEventRepository.js";
import type { WalletCohortState } from "./sellSignalEngine.js";

export const walletCohortStateService = {
  async getForToken(tokenAddress: string, windowMinutes = 15): Promise<WalletCohortState> {
    const counts = await walletEventRepository.countTopWalletEventsForToken(tokenAddress, windowMinutes);
    return {
      buyClusterCount15m: counts.buyClusterCount,
      sellClusterCount15m: counts.sellClusterCount
    };
  }
};
