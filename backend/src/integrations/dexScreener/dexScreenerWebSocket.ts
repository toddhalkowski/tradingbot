import { env } from "../../config/env.js";

let connected = false;

export const dexScreenerWebSocket = {
  start() {
    connected = false;
    return {
      connected,
      message: env.enableDexWebSocket
        ? "DEX Screener public streaming source is not available in this build; polling fallback is active."
        : "DEX WebSocket discovery disabled by configuration."
    };
  },

  status() {
    return {
      connected,
      pollingFallbackEnabled: env.enableDexPollingFallback
    };
  }
};
