import express from "express";
import http from "node:http";
import { previewSellSignal } from "../src/controllers/sellSignalController.js";
import { prisma } from "../src/db/client.js";
import { pairMetricSnapshotRepository } from "../src/db/repositories/pairMetricSnapshotRepository.js";
import { paperPositionRepository } from "../src/db/repositories/paperPositionRepository.js";

const tokenAddress = "SellSignalApiTest111111111111111111111111111111";
const pairAddress = "SellSignalApiPair111111111111111111111111111111";

function postJson<T>(port: number, path: string, body: unknown): Promise<{ status: number; payload: T }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const request = http.request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(data)
        }
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        response.on("end", () => {
          try {
            resolve({
              status: response.statusCode ?? 0,
              payload: JSON.parse(Buffer.concat(chunks).toString("utf8")) as T
            });
          } catch (error) {
            reject(error);
          }
        });
      }
    );
    request.on("error", reject);
    request.write(data);
    request.end();
  });
}

async function main() {
  await prisma.$executeRaw`DELETE FROM paper_positions WHERE token_address = ${tokenAddress}`;
  await prisma.$executeRaw`DELETE FROM pair_metric_snapshots WHERE token_address = ${tokenAddress}`;

  const position = await paperPositionRepository.create({
    sourceWallet: "sell-signal-api-test",
    tokenAddress,
    pairAddress,
    chainId: "solana",
    dexId: "raydium",
    entryTs: new Date(Date.now() - 30 * 60_000),
    entryPriceUsd: 0.00001,
    quantity: 10_000_000,
    notionalUsd: 100
  });

  await pairMetricSnapshotRepository.createFromPair({
    chainId: "solana",
    dexId: "raydium",
    pairAddress,
    tokenAddress,
    tokenName: "Sell Signal API Test",
    tokenSymbol: "SSAPI",
    quoteTokenSymbol: "SOL",
    priceUsd: 0.000017,
    liquidityUsd: 50_000,
    liquidityBase: 1_000_000,
    liquidityQuote: 100,
    fdv: 750_000,
    marketCap: 700_000,
    volume5m: 7_500,
    volume1h: 45_000,
    volume6h: 180_000,
    volume24h: 320_000,
    buys5m: 55,
    sells5m: 18,
    buys1h: 260,
    sells1h: 90,
    buys24h: 1_000,
    sells24h: 700,
    priceChange5m: 8,
    priceChange1h: 38,
    priceChange6h: 80,
    priceChange24h: 140,
    boostAmount: 0,
    pairCreatedAt: new Date(Date.now() - 60 * 60_000),
    rawPayload: { fixture: true },
    dexScreenerUrl: "https://dexscreener.com/solana/test"
  });

  const app = express();
  app.use(express.json());
  app.post("/api/sell-signals/preview", previewSellSignal);
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown test app error" });
  });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to start test server.");

  try {
    const { status, payload } = await postJson<{ preview?: { action?: string } }>(
      address.port,
      "/api/sell-signals/preview",
      { positionId: position.id }
    );
    console.log(JSON.stringify(payload.preview, null, 2));
    if (status < 200 || status >= 300) throw new Error(`Preview endpoint failed with ${status}`);
    if (payload.preview?.action !== "SELL_PARTIAL") {
      throw new Error(`Expected SELL_PARTIAL, received ${payload.preview?.action}`);
    }
    console.log("✅ Sell signal API preview endpoint returned expected payload");
  } finally {
    server.close();
    await prisma.$executeRaw`DELETE FROM paper_positions WHERE token_address = ${tokenAddress}`;
    await prisma.$executeRaw`DELETE FROM pair_metric_snapshots WHERE token_address = ${tokenAddress}`;
    await prisma.$disconnect();
  }
}

void main();
