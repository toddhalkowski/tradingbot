import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";

type WalletLogCallback = (input: { address: string; signature: string; raw: unknown }) => void | Promise<void>;
type WebSocketLike = {
  readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(event: string, listener: (event: { data?: unknown }) => void): void;
};

const OPEN = 1;

export class QuickNodeWebSocketManager {
  private socket?: WebSocketLike;
  private callbacks = new Map<string, WalletLogCallback>();
  private subscriptionIds = new Map<number, string>();
  private requestWallets = new Map<number, string>();
  private requestId = 0;
  private connected = false;

  isConfigured() {
    return Boolean(env.quickNodeSolanaWssUrl);
  }

  getStatus() {
    return {
      configured: this.isConfigured(),
      connected: this.connected,
      activeSubscriptions: this.callbacks.size,
      subscriptionIds: Array.from(this.subscriptionIds.keys())
    };
  }

  connect() {
    if (!this.isConfigured()) return;
    if (this.socket?.readyState === OPEN) return;

    const WebSocketCtor = globalThis.WebSocket as unknown as (new (url: string) => WebSocketLike) | undefined;
    if (!WebSocketCtor) {
      logger.warn("QuickNode WebSocket unavailable in this Node runtime.");
      return;
    }

    this.socket = new WebSocketCtor(env.quickNodeSolanaWssUrl as string);
    this.socket.addEventListener("open", () => {
      this.connected = true;
      logger.info("QuickNode WebSocket connected.");
      for (const address of this.callbacks.keys()) this.sendSubscribe(address);
    });
    this.socket.addEventListener("close", () => {
      this.connected = false;
      this.subscriptionIds.clear();
      logger.warn("QuickNode WebSocket disconnected.");
    });
    this.socket.addEventListener("error", () => {
      this.connected = false;
      logger.warn("QuickNode WebSocket error.");
    });
    this.socket.addEventListener("message", (event) => this.handleMessage(event.data));
  }

  subscribeToWalletLogs(address: string, callback: WalletLogCallback) {
    if (!this.callbacks.has(address) && this.callbacks.size >= env.maxTrackedWallets) {
      logger.warn("[WALLET_SUBSCRIPTION_LIMIT_REACHED]", { address, activeSubscriptions: this.callbacks.size, maxTrackedWallets: env.maxTrackedWallets });
      return;
    }
    this.callbacks.set(address, callback);
    this.connect();
    this.sendSubscribe(address);
    logger.info("[WALLET_SUBSCRIBED]", { address });
  }

  unsubscribeFromWallet(address: string) {
    this.callbacks.delete(address);
    for (const [subscriptionId, walletAddress] of this.subscriptionIds.entries()) {
      if (walletAddress === address) {
        this.send("logsUnsubscribe", [subscriptionId]);
        this.subscriptionIds.delete(subscriptionId);
      }
    }
    logger.info("[WALLET_UNSUBSCRIBED]", { address });
  }

  reconnectWebSocket() {
    this.socket?.close();
    this.socket = undefined;
    this.connected = false;
    this.connect();
  }

  private sendSubscribe(address: string) {
    if (!this.callbacks.has(address)) return;
    this.requestId += 1;
    this.requestWallets.set(this.requestId, address);
    this.sendWithId(this.requestId, "logsSubscribe", [
      { mentions: [address] },
      { commitment: env.quickNodeCommitment }
    ]);
  }

  private send(method: string, params: unknown[]) {
    this.requestId += 1;
    this.sendWithId(this.requestId, method, params);
  }

  private sendWithId(id: number, method: string, params: unknown[]) {
    if (this.socket?.readyState !== OPEN) return;
    this.socket.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
  }

  private handleMessage(data: unknown) {
    if (typeof data !== "string") return;
    const message = JSON.parse(data) as {
      id?: number;
      result?: number;
      method?: string;
      params?: {
        subscription?: number;
        result?: {
          value?: {
            signature?: string;
          };
        };
      };
    };

    if (message.id && typeof message.result === "number") {
      const address = this.requestWallets.get(message.id);
      if (address) this.subscriptionIds.set(message.result, address);
      return;
    }

    const subscription = message.params?.subscription;
    const signature = message.params?.result?.value?.signature;
    if (!subscription || !signature) return;

    const address = this.subscriptionIds.get(subscription);
    const callback = address ? this.callbacks.get(address) : undefined;
    if (address && callback) void callback({ address, signature, raw: message });
  }
}

export const quickNodeWebSocketManager = new QuickNodeWebSocketManager();
