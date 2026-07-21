"use client";

import type { ChartPoint } from "@shared/types";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function PortfolioChart({ data }: { data: ChartPoint[] }) {
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <defs>
            <linearGradient id="portfolioGlow" x1="0" x2="0" y1="0" y2="1">
              <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.52} />
              <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(148,163,184,0.12)" vertical={false} />
          <XAxis dataKey="label" stroke="#64748b" tickLine={false} axisLine={false} />
          <YAxis stroke="#64748b" tickLine={false} axisLine={false} width={48} />
          <Tooltip
            contentStyle={{
              background: "#020617",
              border: "1px solid rgba(56,189,248,0.2)",
              borderRadius: "12px",
              color: "#e2e8f0"
            }}
          />
          <Area type="monotone" dataKey="value" stroke="#38bdf8" strokeWidth={3} fill="url(#portfolioGlow)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
