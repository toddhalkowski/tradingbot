export type PumpPortalEventType = "NEW_TOKEN" | "MIGRATION";

export type PumpPortalDiscoveryEvent = {
  mintAddress: string;
  eventType: PumpPortalEventType;
  signature: string | null;
  receivedAt: Date;
  payload: Record<string, unknown>;
};

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function parsePumpPortalDiscoveryEvent(value: unknown): PumpPortalDiscoveryEvent | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  const mint = [payload.mint, payload.tokenAddress, payload.address]
    .find((candidate) => typeof candidate === "string") as string | undefined;
  if (!mint || !SOLANA_ADDRESS.test(mint)) return null;
  const rawType = `${payload.txType ?? payload.type ?? payload.event ?? ""}`.toLowerCase();
  const eventType: PumpPortalEventType = /migrat|complete|graduate/.test(rawType) ? "MIGRATION" : "NEW_TOKEN";
  return {
    mintAddress: mint,
    eventType,
    signature: typeof payload.signature === "string" ? payload.signature : null,
    receivedAt: new Date(),
    payload
  };
}
