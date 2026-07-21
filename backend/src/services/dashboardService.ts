import { mockRepository } from "./mockRepository.js";
import { coinService } from "./coinService.js";

export const dashboardService = {
  async getDashboard() {
    const dashboard = mockRepository.dashboard();

    if (process.env.MARKET_DATA_MODE === "mock") {
      return dashboard;
    }

    try {
      const trendingCoins = await coinService.getCoins();
      const memeCoinVolume = trendingCoins.reduce((sum, coin) => sum + coin.volume24h, 0);

      return {
        ...dashboard,
        marketStatus: {
          ...dashboard.marketStatus,
          sentiment: "PostgreSQL market data refreshed from DEX Screener",
          memeCoinVolume: memeCoinVolume || dashboard.marketStatus.memeCoinVolume
        },
        trendingCoins: trendingCoins.length > 0 ? trendingCoins.slice(0, 8) : dashboard.trendingCoins
      };
    } catch (error) {
      console.warn(error instanceof Error ? error.message : "PostgreSQL dashboard coin fetch failed");
      return dashboard;
    }
  }
};
