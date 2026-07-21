import { dexScreenerClient } from "../integrations/dexScreener/dexScreenerClient.js";

export const tokenEnrichmentService = {
  enrichToken(chainId: string, tokenAddress: string) {
    return dexScreenerClient.enrichToken(chainId, tokenAddress);
  },

  enrichTokenBatch(chainId: string, tokenAddresses: string[]) {
    return dexScreenerClient.enrichTokenBatch(chainId, tokenAddresses);
  }
};
