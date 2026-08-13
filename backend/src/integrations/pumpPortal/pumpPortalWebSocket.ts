import WebSocket from "ws";
import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";
import { parsePumpPortalDiscoveryEvent, type PumpPortalDiscoveryEvent } from "./pumpPortalTypes.js";

type Handler = (event: PumpPortalDiscoveryEvent) => void | Promise<void>;

class PumpPortalWebSocketManager {
  private socket: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private reconnectAttempt = 0;
  private handlers = new Set<Handler>();

  onEvent(handler: Handler) {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  start() {
    if (!env.pumpPortalEnabled || !env.pumpPortalApiKey) return { started: false, reason: "NOT_CONFIGURED" };
    this.stopped = false;
    this.connect();
    return { started: true, migrations: true, newTokens: env.pumpPortalSubscribeNewTokens };
  }

  private connect() {
    if (this.stopped || this.socket) return;
    const url = `${env.pumpPortalWebSocketUrl}?api-key=${encodeURIComponent(env.pumpPortalApiKey as string)}`;
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.on("open", () => {
      this.reconnectAttempt = 0;
      socket.send(JSON.stringify({ method: "subscribeMigration" }));
      if (env.pumpPortalSubscribeNewTokens) socket.send(JSON.stringify({ method: "subscribeNewToken" }));
      this.heartbeatTimer = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.ping();
      }, 25_000);
      logger.info("[PUMPPORTAL_CONNECTED]", { migrations: true, newTokens: env.pumpPortalSubscribeNewTokens });
    });
    socket.on("message", (data) => {
      try {
        const event = parsePumpPortalDiscoveryEvent(JSON.parse(data.toString()));
        if (!event) return;
        for (const handler of this.handlers) {
          void Promise.resolve(handler(event)).catch((error) => logger.warn("[PUMPPORTAL_HANDLER_FAILED]", {
            error: error instanceof Error ? error.message : "Unknown handler error"
          }));
        }
      } catch { /* subscription acknowledgements and malformed messages are ignored */ }
    });
    let disconnected = false;
    const reconnect = (reason: string) => {
      if (disconnected || this.socket !== socket) return;
      disconnected = true;
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
      this.socket = null;
      if (this.stopped) return;
      const delay = Math.min(60_000, 1_000 * 2 ** Math.min(this.reconnectAttempt++, 6));
      logger.warn("[PUMPPORTAL_DISCONNECTED]", { reason, reconnectInMs: delay });
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
    socket.on("close", () => reconnect("CLOSE"));
    socket.on("error", () => reconnect("ERROR"));
  }
}

export const pumpPortalWebSocket = new PumpPortalWebSocketManager();
