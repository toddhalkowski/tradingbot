import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { neonClient } from "../neonClient.js";

export const pairRepository = {
  async upsertPair(pair: NormalizedDexPair, tokenId: string) {
    return neonClient.dexPair.upsert({
      where: {
        chainId_pairAddress: {
          chainId: pair.chainId,
          pairAddress: pair.pairAddress
        }
      },
      create: {
        chainId: pair.chainId,
        pairAddress: pair.pairAddress,
        dexId: pair.dexId,
        tokenId,
        quoteTokenSymbol: pair.quoteTokenSymbol,
        priceUsd: pair.priceUsd,
        priceNative: pair.priceNative,
        liquidityUsd: pair.liquidityUsd,
        liquidityBase: pair.liquidityBase,
        liquidityQuote: pair.liquidityQuote,
        fdv: pair.fdv,
        marketCap: pair.marketCap,
        volume5m: pair.volume5m,
        volume1h: pair.volume1h,
        volume6h: pair.volume6h,
        volume24h: pair.volume24h,
        buys5m: pair.buys5m,
        sells5m: pair.sells5m,
        buys1h: pair.buys1h,
        sells1h: pair.sells1h,
        buys24h: pair.buys24h,
        sells24h: pair.sells24h,
        priceChange5m: pair.priceChange5m,
        priceChange1h: pair.priceChange1h,
        priceChange6h: pair.priceChange6h,
        priceChange24h: pair.priceChange24h,
        pairCreatedAt: pair.pairCreatedAt,
        dexScreenerUrl: pair.dexScreenerUrl,
        rawPayloadJson: pair.rawPayload as object
      },
      update: {
        dexId: pair.dexId,
        quoteTokenSymbol: pair.quoteTokenSymbol,
        priceUsd: pair.priceUsd,
        priceNative: pair.priceNative,
        liquidityUsd: pair.liquidityUsd,
        liquidityBase: pair.liquidityBase,
        liquidityQuote: pair.liquidityQuote,
        fdv: pair.fdv,
        marketCap: pair.marketCap,
        volume5m: pair.volume5m,
        volume1h: pair.volume1h,
        volume6h: pair.volume6h,
        volume24h: pair.volume24h,
        buys5m: pair.buys5m,
        sells5m: pair.sells5m,
        buys1h: pair.buys1h,
        sells1h: pair.sells1h,
        buys24h: pair.buys24h,
        sells24h: pair.sells24h,
        priceChange5m: pair.priceChange5m,
        priceChange1h: pair.priceChange1h,
        priceChange6h: pair.priceChange6h,
        priceChange24h: pair.priceChange24h,
        pairCreatedAt: pair.pairCreatedAt,
        dexScreenerUrl: pair.dexScreenerUrl,
        rawPayloadJson: pair.rawPayload as object
      }
    });
  },

  async findByAddress(pairAddress: string) {
    return neonClient.dexPair.findFirst({
      where: { pairAddress },
      include: { token: true }
    });
  }
};
