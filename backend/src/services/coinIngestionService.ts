import type { Coin } from "../../../shared/types.js";
import { prisma } from "../db/client.js";
import { dexScreenerService } from "./dexScreenerService.js";
import { classifyCoinForIngestion, shouldDeleteCoin } from "./coinRetentionPolicy.js";

type IngestionSummary = {
  considered: number;
  stored: number;
  skipped: number;
  priceHistoryRows: number;
  errors: number;
};

type StoredCoinContext = {
  isTracked?: boolean;
  isFavorite?: boolean;
  isInPortfolio?: boolean;
  purchasedByTrackedWallet?: boolean;
};

function dateOrNull(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function coinWriteData(coin: Coin, reasons: string[], flags: {
  isTrending?: boolean;
  isTracked?: boolean;
  isFavorite?: boolean;
  isInPortfolio?: boolean;
  purchasedByTrackedWallet?: boolean;
}) {
  const now = new Date();

  return {
    name: coin.name,
    symbol: coin.symbol,
    contractAddress: coin.contractAddress,
    chainId: coin.chainId,
    dexId: coin.dexId,
    pairAddress: coin.pairAddress,
    dexUrl: coin.dexUrl,
    dataSource: coin.dataSource ?? "dexscreener",
    priceNative: coin.priceNative,
    price: coin.price,
    marketCap: coin.marketCap,
    liquidity: coin.liquidity,
    volume24h: coin.volume24h,
    change24h: coin.change24h,
    // Legacy non-null DB column; zero is storage-only and API mapping labels it unavailable.
    holderCount: coin.holderCount ?? 0,
    smartWalletCount: coin.smartWalletCount,
    riskLevel: coin.riskLevel,
    boosts: coin.boosts ?? 0,
    pairCreatedAt: dateOrNull(coin.pairCreatedAt),
    isTrending: Boolean(flags.isTrending),
    isTracked: Boolean(flags.isTracked),
    isFavorite: Boolean(flags.isFavorite),
    isInPortfolio: Boolean(flags.isInPortfolio),
    purchasedByTrackedWallet: Boolean(flags.purchasedByTrackedWallet),
    isSpam: false,
    trackingReasons: reasons,
    lastActivityAt: coin.volume24h > 0 ? now : dateOrNull(coin.updatedAt) ?? now,
    lastIngestedAt: now
  };
}

async function withRetry<T>(operation: () => Promise<T>, retries = 2, delayMs = 1_500): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : "Unknown DEX Screener ingestion error";
      console.warn(`DEX Screener ingestion attempt ${attempt + 1} failed: ${message}`);

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
      }
    }
  }

  throw lastError;
}

async function storedCoinContext(contractAddress: string): Promise<StoredCoinContext> {
  const existing = await prisma.coin.findUnique({
    where: { contractAddress },
    select: {
      isTracked: true,
      isFavorite: true,
      isInPortfolio: true,
      purchasedByTrackedWallet: true
    }
  });

  return existing ?? {};
}

export const coinIngestionService = {
  async refreshProtectionFlags() {
    await prisma.$executeRaw`
      update "coins"
      set "is_in_portfolio" = exists (
        select 1 from "portfolio"
        where "portfolio"."coin_id" = "coins"."id"
      )
    `;

    await prisma.$executeRaw`
      update "coins"
      set "purchased_by_tracked_wallet" = exists (
        select 1
        from "trades"
        join "wallets" on "wallets"."id" = "trades"."wallet_id"
        where "trades"."coin_id" = "coins"."id"
          and "trades"."type" = 'BUY'
          and "wallets"."status" in ('Tracking', 'Hot', 'Watchlist')
      )
    `;
  },

  async ingestTrendingCoinsFromDexScreener(): Promise<IngestionSummary> {
    let trendingCoins: Coin[];
    try {
      trendingCoins = await withRetry(() => dexScreenerService.getTrendingSolanaTokens());
    } catch (error) {
      console.error(error instanceof Error ? `DEX Screener ingestion failed after retries: ${error.message}` : "DEX Screener ingestion failed after retries");
      return {
        considered: 0,
        stored: 0,
        skipped: 0,
        priceHistoryRows: 0,
        errors: 1
      };
    }

    let stored = 0;
    let skipped = 0;
    let priceHistoryRows = 0;

    for (const coin of trendingCoins) {
      const existingContext = await storedCoinContext(coin.contractAddress);
      const context = {
        ...existingContext,
        isTrending: true
      };
      const decision = classifyCoinForIngestion(coin, context);

      if (!decision.shouldStore) {
        skipped += 1;
        continue;
      }

      const data = coinWriteData(coin, decision.reasons, context);
      const saved = await prisma.coin.upsert({
        where: { contractAddress: coin.contractAddress },
        create: data,
        update: {
          ...data,
          isTracked: existingContext.isTracked ?? data.isTracked,
          isFavorite: existingContext.isFavorite ?? data.isFavorite,
          isInPortfolio: existingContext.isInPortfolio ?? data.isInPortfolio,
          purchasedByTrackedWallet: existingContext.purchasedByTrackedWallet ?? data.purchasedByTrackedWallet
        }
      });

      stored += 1;
      console.info(
        `Coin updated from DEX Screener: ${saved.symbol} (${saved.contractAddress}) price=${saved.price.toString()} liquidity=${saved.liquidity.toString()} volume24h=${saved.volume24h.toString()}`
      );

      if (decision.shouldStorePriceHistory) {
        await prisma.priceHistory.create({
          data: {
            coinId: saved.id,
            price: coin.price,
            liquidity: coin.liquidity,
            marketCap: coin.marketCap,
            volume24h: coin.volume24h
          }
        });
        priceHistoryRows += 1;
      }
    }

    return {
      considered: trendingCoins.length,
      stored,
      skipped,
      priceHistoryRows,
      errors: 0
    };
  },

  async cleanupInactiveCoins() {
    await this.refreshProtectionFlags();

    const candidates = await prisma.coin.findMany({
      select: {
        id: true,
        liquidity: true,
        volume24h: true,
        lastActivityAt: true,
        isSpam: true,
        isTracked: true,
        isFavorite: true,
        isInPortfolio: true,
        purchasedByTrackedWallet: true
      }
    });

    const idsToDelete = candidates
      .filter((coin) =>
        shouldDeleteCoin({
          liquidity: Number(coin.liquidity),
          volume24h: Number(coin.volume24h),
          lastActivityAt: coin.lastActivityAt,
          isSpam: coin.isSpam,
          isTracked: coin.isTracked,
          isFavorite: coin.isFavorite,
          isInPortfolio: coin.isInPortfolio,
          purchasedByTrackedWallet: coin.purchasedByTrackedWallet
        })
      )
      .map((coin) => coin.id);

    const legacyResult = idsToDelete.length === 0
      ? { count: 0 }
      : await prisma.coin.deleteMany({
        where: {
          id: {
            in: idsToDelete
          }
        }
      });

    // Discovery tokens are historical experiment evidence. Pool membership is
    // archived separately; deleting token rows would cascade away pair context
    // and make X/wallet/source attribution impossible to reproduce.
    const discoveredTokensDeleted = 0;

    return {
      deleted: legacyResult.count + discoveredTokensDeleted,
      legacyCoinsDeleted: legacyResult.count,
      discoveredTokensDeleted
    };
  }
};
