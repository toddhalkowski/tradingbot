import type { SolanaReadTokenBalance } from "../integrations/solanaRead/solanaReadTypes.js";

export type TokenBalanceDelta = {
  mint: string;
  pre: number;
  post: number;
  delta: number;
  decimals?: number;
};

function amount(balance: SolanaReadTokenBalance) {
  const parsed = balance.uiTokenAmount?.uiAmount;
  if (parsed !== null && parsed !== undefined) return parsed;
  const raw = Number(balance.uiTokenAmount?.amount ?? 0);
  const decimals = balance.uiTokenAmount?.decimals ?? 0;
  return raw / 10 ** decimals;
}

export function diffTokenBalances(pre: SolanaReadTokenBalance[] = [], post: SolanaReadTokenBalance[] = [], owner?: string) {
  const balances = new Map<string, TokenBalanceDelta>();

  for (const balance of pre.filter((item) => !owner || item.owner === owner)) {
    balances.set(balance.mint, {
      mint: balance.mint,
      pre: amount(balance),
      post: 0,
      delta: -amount(balance),
      decimals: balance.uiTokenAmount?.decimals
    });
  }

  for (const balance of post.filter((item) => !owner || item.owner === owner)) {
    const current = balances.get(balance.mint) ?? {
      mint: balance.mint,
      pre: 0,
      post: 0,
      delta: 0,
      decimals: balance.uiTokenAmount?.decimals
    };
    current.post = amount(balance);
    current.delta = current.post - current.pre;
    current.decimals = current.decimals ?? balance.uiTokenAmount?.decimals;
    balances.set(balance.mint, current);
  }

  return Array.from(balances.values()).filter((item) => Math.abs(item.delta) > 0);
}
