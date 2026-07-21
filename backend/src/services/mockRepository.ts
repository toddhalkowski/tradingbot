import { mockData } from "./mockDataFallback.js";
import type { Settings } from "../../../shared/types.js";

let notifications = [...mockData.notifications];
let settings: Settings = { ...mockData.settings };

export const mockRepository = {
  dashboard() {
    return {
      ...mockData.dashboard,
      recentAlerts: notifications.slice(0, 3),
      recentNotifications: notifications.slice(0, 4)
    };
  },
  wallets() {
    return mockData.wallets;
  },
  wallet(id: string) {
    return mockData.wallets.find((wallet) => wallet.id === id);
  },
  coins() {
    return mockData.coins;
  },
  coin(id: string) {
    return mockData.coins.find((coin) => coin.id === id);
  },
  tradesByWallet(walletId: string) {
    return mockData.trades.filter((trade) => trade.walletId === walletId);
  },
  tradesByCoin(coinId: string) {
    return mockData.trades.filter((trade) => trade.coinId === coinId);
  },
  portfolio() {
    return mockData.portfolio;
  },
  notifications() {
    return notifications;
  },
  markNotificationRead(id: string) {
    notifications = notifications.map((notification) =>
      notification.id === id ? { ...notification, isRead: true } : notification
    );
    return notifications.find((notification) => notification.id === id);
  },
  aiDecisions() {
    return mockData.aiDecisions;
  },
  settings() {
    return settings;
  },
  updateSettings(input: Partial<Settings>) {
    settings = { ...settings, ...input, autoTradingEnabled: false, updatedAt: new Date().toISOString() };
    return settings;
  }
};
