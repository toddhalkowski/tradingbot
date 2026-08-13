import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { Coin, Trade } from "@shared/types";
import { SystemAwareEmpty } from "@/components/system/system-aware-empty";

type TradeView = {
  trade: Trade;
  coin?: Coin;
  pnlUsd: number;
  pnlPercent: number;
  isWin: boolean;
};

function relativeTime(value: string) {
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function buildTradeViews(trades: Trade[], coins: Coin[]): TradeView[] {
  const costBasis = new Map<string, { quantity: number; cost: number }>();
  const views: TradeView[] = [];
  const sorted = [...trades].sort((a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime());

  for (const trade of sorted) {
    const coin = coins.find((item) => item.id === trade.coinId || item.contractAddress === trade.coinId);
    const position = costBasis.get(trade.coinId) ?? { quantity: 0, cost: 0 };
    let pnlUsd = 0;

    if (trade.type === "BUY") {
      position.quantity += trade.amount;
      position.cost += trade.valueUsd;
      costBasis.set(trade.coinId, position);
      pnlUsd = coin ? trade.amount * coin.price - trade.valueUsd : 0;
    } else {
      const averageCost = position.quantity > 0 ? position.cost / position.quantity : trade.price;
      const soldQuantity = Math.min(position.quantity, trade.amount);
      const soldCost = soldQuantity * averageCost;
      pnlUsd = trade.valueUsd - soldCost;
      position.quantity = Math.max(0, position.quantity - trade.amount);
      position.cost = Math.max(0, position.cost - soldCost);
      costBasis.set(trade.coinId, position);
    }

    const basis = trade.type === "BUY" ? trade.valueUsd : Math.max(0.01, trade.valueUsd - pnlUsd);
    views.push({
      trade,
      coin,
      pnlUsd,
      pnlPercent: basis ? (pnlUsd / basis) * 100 : 0,
      isWin: pnlUsd >= 0
    });
  }

  return views.reverse();
}

function TokenAvatar({ symbol, tokenAddress, index }: { symbol: string; tokenAddress?: string; index: number }) {
  const styles = [
    "from-emerald-400/30 via-lime-300/10 to-black text-emerald-200 border-emerald-300/25",
    "from-orange-400/30 via-amber-300/10 to-black text-orange-200 border-orange-300/25",
    "from-cyan-400/30 via-blue-300/10 to-black text-cyan-200 border-cyan-300/25",
    "from-violet-400/30 via-fuchsia-300/10 to-black text-violet-200 border-violet-300/25"
  ];
  return (
    <div className={`relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border bg-gradient-to-br ${styles[index % styles.length]}`}>
      <div className="absolute inset-1 rounded-full border border-white/10" />
      <span className="relative font-mono text-[9px] font-black">{symbol.slice(0, 3).toUpperCase()}</span>
      {tokenAddress ? (
        // Dex Screener serves public token artwork by public Solana mint.
        // Tokens without artwork keep the generated symbol avatar underneath.
        <img
          src={`https://dd.dexscreener.com/ds-data/tokens/solana/${tokenAddress}.png`}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : null}
    </div>
  );
}

export function TradeTimeline({ trades, coins }: { trades: Trade[]; coins: Coin[] }) {
  const rows = buildTradeViews(trades, coins).slice(0, 4);

  return (
    <GlassCard className="rounded-lg p-0">
      <div className="flex items-center justify-between border-b border-white/[0.05] px-5 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Recent trades</p>
          <p className="mt-1 text-[10px] text-slate-700">Live mark and realized performance</p>
        </div>
        <Link href="/paper-trades" className="rounded border border-violet-300/10 bg-violet-400/[0.06] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-violet-300 transition hover:border-violet-300/25">
          View all
        </Link>
      </div>

      <div className="divide-y divide-white/[0.045] px-4">
        {rows.length === 0 ? (
          <SystemAwareEmpty kind="trades" compact />
        ) : rows.map((row, index) => {
          const symbol = row.coin?.symbol ?? "TOKEN";
          return (
            <div key={row.trade.id} className="group grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 py-3 transition hover:bg-white/[0.015]">
              <TokenAvatar symbol={symbol} tokenAddress={row.coin?.contractAddress ?? row.trade.coinId} index={index} />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-100">{symbol} <span className="font-normal text-slate-700">/ SOL</span></p>
                <div className="mt-1 flex items-center gap-2">
                  <span className={row.trade.type === "BUY" ? "text-[9px] font-semibold text-emerald-300" : "text-[9px] font-semibold text-rose-400"}>
                    {row.trade.type === "BUY" ? "Long" : "Exit"}
                  </span>
                  <span className="font-mono text-[8px] text-slate-700">{formatCurrency(row.trade.valueUsd, 2)}</span>
                </div>
              </div>
              <div className="text-right">
                <div className={row.isWin ? "flex items-center justify-end gap-1 font-mono text-[11px] font-semibold text-emerald-300" : "flex items-center justify-end gap-1 font-mono text-[11px] font-semibold text-rose-400"}>
                  {row.isWin ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                  {row.pnlUsd >= 0 ? "+" : ""}{formatCurrency(row.pnlUsd, 2)}
                </div>
                <p className={row.isWin ? "mt-0.5 font-mono text-[9px] text-emerald-400/75" : "mt-0.5 font-mono text-[9px] text-rose-400/75"}>
                  {formatPercent(row.pnlPercent)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-12 text-right text-[9px] text-slate-700">{relativeTime(row.trade.executedAt)}</span>
                <ChevronRight className="h-3 w-3 text-slate-800 transition group-hover:text-emerald-300" />
              </div>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
