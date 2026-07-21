import { ActivePositionsTable } from "./ActivePositionsTable";
import { AIPortfolioReadout } from "./AIPortfolioReadout";
import { MarketPulsePanel } from "./MarketPulsePanel";
import { PortfolioAllocationRing } from "./PortfolioAllocationRing";
import { PortfolioEquityCurve } from "./PortfolioEquityCurve";
import { PortfolioHeader } from "./PortfolioHeader";
import { PortfolioMetricGrid } from "./PortfolioMetricGrid";
import { PositionPerformanceMatrix } from "./PositionPerformanceMatrix";
import { ProfitLossAnalytics } from "./ProfitLossAnalytics";
import { RiskExposurePanel } from "./RiskExposurePanel";
import { SignalScoreHistory } from "./SignalScoreHistory";
import { TradeTimeline } from "./TradeTimeline";
import { buildPortfolioModel, type PortfolioData } from "./portfolio-types";
import type { Coin } from "@shared/types";

export function PortfolioCommandCenter({ data, marketCoins }: { data: PortfolioData; marketCoins: Coin[] }) {
  const model = buildPortfolioModel(data);

  return (
    <div className="space-y-6">
      <PortfolioHeader model={model} />
      <PortfolioMetricGrid model={model} />

      {model.mode === "NOT_CONNECTED" ? (
        <section className="rounded-3xl border border-amber-300/20 bg-amber-500/10 p-8 text-center">
          <p className="text-xl font-semibold text-white">Portfolio backend is temporarily unavailable.</p>
          <p className="mt-2 text-sm text-amber-100/80">
            This is a connection state, not a paper-trade result. The page is showing the configured paper starting balance until Neon/backend data is reachable again.
          </p>
        </section>
      ) : null}

      {model.mode === "WATCHLIST_ONLY" ? (
        <section className="rounded-3xl border border-dashed border-cyan-300/20 bg-slate-950/50 p-8 text-center">
          <p className="text-xl font-semibold text-white">Portfolio tracking is ready.</p>
          <p className="mt-2 text-sm text-slate-400">Connect wallet or enable paper portfolio mode in a future phase. Live alerts and DEX Screener market pulse remain available.</p>
        </section>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.55fr_0.9fr]">
        <PortfolioEquityCurve data={data.performanceChart} />
        <div className="space-y-6">
          <ProfitLossAnalytics model={model} />
          <RiskExposurePanel positions={model.positions} />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <PortfolioAllocationRing positions={model.positions} />
        <SignalScoreHistory positions={model.positions} />
      </div>

      <PositionPerformanceMatrix positions={model.positions} />
      <ActivePositionsTable positions={model.positions} />
      <MarketPulsePanel coins={marketCoins} />
      <TradeTimeline trades={data.trades} coins={data.coins} />
      <AIPortfolioReadout model={model} />
    </div>
  );
}
