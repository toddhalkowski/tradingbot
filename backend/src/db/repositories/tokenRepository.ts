import type { NormalizedDexPair } from "../../integrations/dexScreener/dexScreenerTypes.js";
import { neonClient } from "../neonClient.js";

export const tokenRepository = {
  async upsertToken(pair: NormalizedDexPair) {
    return neonClient.token.upsert({
      where: {
        chainId_tokenAddress: {
          chainId: pair.chainId,
          tokenAddress: pair.tokenAddress
        }
      },
      create: {
        chainId: pair.chainId,
        tokenAddress: pair.tokenAddress,
        name: pair.tokenName,
        symbol: pair.tokenSymbol,
        imageUrl: pair.imageUrl,
        websiteUrl: pair.websiteUrl,
        twitterUrl: pair.twitterUrl,
        telegramUrl: pair.telegramUrl
      },
      update: {
        name: pair.tokenName,
        symbol: pair.tokenSymbol,
        imageUrl: pair.imageUrl,
        websiteUrl: pair.websiteUrl,
        twitterUrl: pair.twitterUrl,
        telegramUrl: pair.telegramUrl
      }
    });
  },

  async latest(limit = 50) {
    return neonClient.token.findMany({
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: {
        pairs: {
          orderBy: { updatedAt: "desc" },
          take: 1
        }
      }
    });
  }
};
