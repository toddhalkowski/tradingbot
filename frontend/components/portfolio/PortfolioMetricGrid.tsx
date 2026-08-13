"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { Activity, Banknote, CircleDollarSign, Crosshair, Layers3, ReceiptText, Target, TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import type { buildPortfolioModel } from "./portfolio-types";
import type { Coin } from "@shared/types";
import { formatCompact } from "@/lib/utils/format";

type PortfolioModel = ReturnType<typeof buildPortfolioModel>;
type Tone = "green" | "red" | "amber" | "cyan" | "purple";

function normalizedPoints(values: number[]) {
  const safeValues = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const minimum = Math.min(...safeValues);
  const maximum = Math.max(...safeValues);
  const range = Math.max(maximum - minimum, Math.abs(maximum) * 0.04, 1);
  return safeValues.map((value, index) => ({
    x: 1 + (index / Math.max(1, safeValues.length - 1)) * 90,
    y: 27 - ((value - minimum) / range) * 24
  }));
}

function MiniTrace({ values, tone, bars = false }: { values: number[]; tone: Tone; bars?: boolean }) {
  const rawId = useId();
  const gradientId = `trace-${rawId.replace(/:/g, "")}`;
  const color = {
    green: "#00f07a",
    red: "#fb3355",
    amber: "#f59e0b",
    cyan: "#22d3ee",
    purple: "#c43cff"
  }[tone];
  const points = normalizedPoints(values);
  const line = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = `1,30 ${line} 91,30`;
  const barWidth = Math.max(1.5, 82 / Math.max(points.length, 1));

  return (
    <svg viewBox="0 0 92 30" className="h-8 w-24 opacity-90" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {bars ? (
        points.map((point, index) => (
          <rect
            key={`${point.x}-${index}`}
            x={point.x - barWidth / 2}
            y={point.y}
            width={barWidth}
            height={30 - point.y}
            rx="0.75"
            fill={color}
            opacity={0.28 + (index / Math.max(1, points.length - 1)) * 0.65}
          />
        ))
      ) : (
        <>
          <polygon points={area} fill={`url(#${gradientId})`} />
          <polyline points={line} fill="none" stroke={color} strokeWidth="1.35" strokeLinejoin="round" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function PortfolioMetricGrid({ model, marketCoins = [] }: { model: PortfolioModel; marketCoins?: Coin[] }) {
  const marketVolume = marketCoins.reduce((sum, coin) => sum + coin.volume24h, 0);
  const equityHistory = model.performanceChart.map((point) => point.value);
  const closedEquityHistory = model.performanceChart
    .filter((point) => point.label !== "Now")
    .map((point) => point.value);
  const pnlHistory = equityHistory.map((value) => value - model.startingBalance);

  let runningCash = model.startingBalance;
  const cashHistory = [runningCash];
  for (const trade of [...model.trades].sort((a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime())) {
    runningCash += trade.type === "SELL" ? trade.valueUsd : -trade.valueUsd;
    cashHistory.push(Number(runningCash.toFixed(2)));
  }

  let wins = 0;
  const winRateHistory = [0];
  for (let index = 1; index < closedEquityHistory.length; index += 1) {
    if (closedEquityHistory[index] > closedEquityHistory[index - 1]) wins += 1;
    winRateHistory.push((wins / index) * 100);
  }

  const volumeHistory = [...marketCoins]
    .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime())
    .map((coin) => coin.volume24h);

  const metrics = [
    { label: "Cohort Equity", value: formatCurrency(model.totalValue, 2), change: `Initial ${formatCurrency(model.startingBalance, 0)}`, tone: "cyan" as const, detail: "Current strategy performance", icon: CircleDollarSign, primary: true, trace: equityHistory },
    { label: "Total P/L", value: formatCurrency(model.totalPnl, 2), change: formatPercent(model.startingBalance ? (model.totalPnl / model.startingBalance) * 100 : 0), tone: model.totalPnl >= 0 ? "green" as const : "red" as const, detail: "Net performance", icon: model.totalPnl >= 0 ? TrendingUp : TrendingDown, primary: true, trace: pnlHistory },
    { label: "Cash Reserve", value: formatCurrency(model.cashAvailable, 2), change: `${formatCurrency(model.capitalDeposits, 0)} funded · available for orders`, tone: "amber" as const, detail: `${model.capitalDepositCount} funding adjustment${model.capitalDepositCount === 1 ? "" : "s"} preserved in the ledger and excluded from P/L`, icon: Banknote, primary: true, trace: cashHistory },
    { label: "Win Rate", value: `${model.winRate.toFixed(1)}%`, change: `${model.completedTrades} samples`, tone: "purple" as const, detail: "Closed positions", icon: Target, primary: true, trace: winRateHistory },
    { label: "24h Volume", value: `$${formatCompact(marketVolume)}`, change: `${marketCoins.length} tracked assets`, tone: "purple" as const, detail: "Market activity", icon: Activity, primary: true, trace: volumeHistory, bars: true },
    { label: "Realized P/L", value: formatCurrency(model.totalRealized, 2), change: `${model.completedTrades} closed`, tone: model.totalRealized >= 0 ? "green" as const : "red" as const, detail: "Locked result", icon: ReceiptText },
    { label: "Unrealized P/L", value: formatCurrency(model.totalUnrealized, 2), change: `${model.openPositions} live`, tone: model.totalUnrealized >= 0 ? "green" as const : "red" as const, detail: "Mark to market", icon: Activity },
    { label: "Open Positions", value: String(model.openPositions), change: `${model.memeAllocation.toFixed(1)}% allocated`, tone: "cyan" as const, detail: "Monitored", icon: Layers3 },
    { label: "Completed", value: String(model.completedTrades), change: "Training sample", tone: "purple" as const, detail: "Fully exited", icon: WalletCards },
    { label: "Avg Return", value: formatPercent(model.averageRoi), change: "Per closed trade", tone: model.averageRoi >= 0 ? "green" as const : "red" as const, detail: "Efficiency", icon: Crosshair },
    { label: "Best Performer", value: formatPercent(model.bestClosedTrade), change: "Top closed trade", tone: "green" as const, detail: "Peak result", icon: TrendingUp }
  ];
  const toneClasses = {
    green: "border-emerald-300/15 bg-emerald-400/[0.07] text-emerald-300",
    red: "border-rose-300/15 bg-rose-400/[0.07] text-rose-300",
    amber: "border-amber-300/15 bg-amber-400/[0.07] text-amber-300",
    cyan: "border-cyan-300/15 bg-cyan-400/[0.07] text-cyan-200",
    purple: "border-violet-300/15 bg-violet-400/[0.07] text-violet-300"
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {metrics.filter((metric) => metric.primary).map((metric, index) => (
          <motion.div
            key={metric.label}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.06, duration: 0.4 }}
            whileHover={{ y: -3 }}
            className="command-panel rounded-lg border border-emerald-300/[0.09] bg-[linear-gradient(145deg,rgba(8,15,21,0.96),rgba(3,7,11,0.96))] p-4 shadow-[0_18px_50px_rgba(0,0,0,0.25)]"
            title={metric.detail}
          >
            <div className="flex items-center justify-between">
              <p className="data-label">{metric.label}</p>
              <metric.icon className={cn("h-4 w-4", toneClasses[metric.tone].split(" ").at(-1))} />
            </div>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-2xl font-semibold tracking-[-0.04em] text-white">{metric.value}</p>
                <span className={cn("mt-2 block font-mono text-[10px]", toneClasses[metric.tone].split(" ").at(-1))}>{metric.change}</span>
              </div>
              <MiniTrace
                values={metric.trace?.slice(-24) ?? []}
                tone={metric.tone}
                bars={"bars" in metric && metric.bars}
              />
            </div>
          </motion.div>
        ))}
      </div>
      <div className="grid overflow-hidden rounded-2xl border border-white/[0.055] bg-white/[0.04] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {metrics.filter((metric) => !metric.primary).map((metric) => (
          <div key={metric.label} className="bg-[#050a0f]/95 p-4 transition hover:bg-cyan-300/[0.035]">
            <div className="flex items-center gap-2">
              <metric.icon className={cn("h-3.5 w-3.5", toneClasses[metric.tone].split(" ").at(-1))} />
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600">{metric.label}</p>
            </div>
            <p className="mt-2 font-mono text-sm font-semibold text-slate-100">{metric.value}</p>
            <p className="mt-1 text-[10px] text-slate-600">{metric.change}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
