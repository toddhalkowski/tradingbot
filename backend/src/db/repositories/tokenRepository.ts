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
  },

  async activeLatest(limit = 100) {
    const rows = await neonClient.$queryRaw<Array<{ id: string }>>`
      SELECT token.id
      FROM tokens token
      JOIN candidate_pool_memberships membership ON membership.token_address = token.token_address
      WHERE membership.state IN ('WARMING_UP', 'ACTIVE_QUALIFIED', 'TRADE_PROTECTED')
      ORDER BY membership.updated_at DESC, token.updated_at DESC
      LIMIT ${limit}
    `;
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const tokens = await neonClient.token.findMany({
      where: { id: { in: ids } },
      include: { pairs: { orderBy: { updatedAt: "desc" }, take: 1 } }
    });
    const order = new Map(ids.map((id, index) => [id, index]));
    return tokens.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }
};
