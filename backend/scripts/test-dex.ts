import { env } from "../src/config/env.js";
import { dexScreenerClient } from "../src/integrations/dexScreener/dexScreenerClient.js";

const events = await dexScreenerClient.discoverSolanaEvents();
const tokenAddress = process.argv[2] ?? events[0]?.tokenAddress;

if (!tokenAddress) {
  console.error("No live Solana token discovered from DEX Screener.");
  process.exit(1);
}

const pair = await dexScreenerClient.enrichToken(env.alertChainId, tokenAddress);

if (!pair) {
  console.error("No pair data found for token.");
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      chainId: pair.chainId,
      token: pair.tokenSymbol,
      tokenName: pair.tokenName,
      tokenAddress: pair.tokenAddress,
      pairAddress: pair.pairAddress,
      priceUsd: pair.priceUsd,
      liquidityUsd: pair.liquidityUsd,
      marketCap: pair.marketCap,
      fdv: pair.fdv,
      volume5m: pair.volume5m,
      volume1h: pair.volume1h,
      buys5m: pair.buys5m,
      sells5m: pair.sells5m,
      dexScreenerUrl: pair.dexScreenerUrl
    },
    null,
    2
  )
);
