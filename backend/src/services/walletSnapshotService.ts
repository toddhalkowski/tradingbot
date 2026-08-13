import { solanaReadClient } from "../integrations/solanaRead/solanaReadClient.js";
import { walletBalanceRepository } from "../db/repositories/walletBalanceRepository.js";
import { trackedWalletRepository } from "../db/repositories/trackedWalletRepository.js";
import { tokenEnrichmentService } from "./tokenEnrichmentService.js";

function tokenAccountAmount(account: Awaited<ReturnType<typeof solanaReadClient.getTokenAccountsByOwner>>["value"][number]) {
  const tokenAmount = account.account.data.parsed?.info?.tokenAmount;
  const rawAmount = Number(tokenAmount?.amount ?? 0);
  const decimals = tokenAmount?.decimals ?? 0;
  const uiAmount = tokenAmount?.uiAmount ?? Number(tokenAmount?.uiAmountString ?? rawAmount / 10 ** decimals);
  return {
    mint: account.account.data.parsed?.info?.mint,
    rawAmount,
    decimals,
    uiAmount
  };
}

export const walletSnapshotService = {
  async refresh(walletId: string, address: string) {
    const [solBalance, tokenAccounts] = await Promise.all([
      solanaReadClient.getBalance(address, { priority: "QUALIFIED_WALLET" }),
      solanaReadClient.getTokenAccountsByOwner(address, { priority: "QUALIFIED_WALLET" })
    ]);

    const parsedAccounts = tokenAccounts.value
      .map(tokenAccountAmount)
      .filter((item): item is { mint: string; rawAmount: number; decimals: number; uiAmount: number } => Boolean(item.mint));

    const enrichments = await tokenEnrichmentService.enrichTokenBatch("solana", parsedAccounts.map((item) => item.mint)).catch(() => []);
    const enrichmentByMint = new Map(enrichments.map((item) => [item.tokenAddress, item]));

    await Promise.all(parsedAccounts.map((account) => {
      const market = enrichmentByMint.get(account.mint);
      const priceUsd = market?.priceUsd ?? null;
      return walletBalanceRepository.upsert({
        walletId,
        tokenMint: account.mint,
        tokenSymbol: market?.tokenSymbol ?? null,
        tokenName: market?.tokenName ?? null,
        amount: account.rawAmount,
        decimals: account.decimals,
        uiAmount: account.uiAmount,
        priceUsd,
        valueUsd: priceUsd === null ? null : account.uiAmount * priceUsd
      });
    }));

    await trackedWalletRepository.updateSnapshot(walletId, solBalance);
    return {
      solBalance,
      tokenHoldings: parsedAccounts.length
    };
  }
};
