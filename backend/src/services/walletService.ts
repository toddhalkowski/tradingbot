import { mockData } from "./mockDataFallback.js";
import { mockRepository } from "./mockRepository.js";
import { walletTrackingService } from "./walletTrackingService.js";

export const walletService = {
  async getWallets() {
    if (walletTrackingService.isConfigured()) {
      const wallets = await walletTrackingService.listWallets().catch(() => []);
      if (wallets.length > 0) return wallets;
    }
    return mockRepository.wallets();
  },

  async getWalletDetail(id: string) {
    if (walletTrackingService.isConfigured()) {
      const tracked = await walletTrackingService.getWalletDetail(id).catch(() => undefined);
      if (tracked) return tracked;
    }

    const wallet = mockRepository.wallet(id);
    if (!wallet) return undefined;
    return {
      wallet,
      recentBuys: mockRepository.tradesByWallet(id).filter((trade) => trade.type === "BUY"),
      recentSells: mockRepository.tradesByWallet(id).filter((trade) => trade.type === "SELL"),
      currentHoldings: mockData.portfolio,
      performanceChart: mockData.portfolioChart,
      aiSummary:
        "Mock summary: this wallet enters early momentum pockets, rotates quickly, and tends to reduce exposure when volume stalls.",
      riskScore: wallet.riskScore,
      trackingStatus: wallet.status
    };
  }
};
