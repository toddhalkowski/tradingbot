"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartPoint } from "@shared/types";

const numberFormat = new Intl.NumberFormat("en-US");

export function TerminalLineChart({ data }: { data: ChartPoint[] }) {
  const current = data.at(-1)?.value ?? 0;

  return (
    <div className="h-[360px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: 0, right: 18, top: 18, bottom: 0 }}>
          <defs>
            <linearGradient id="terminalEquity" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.45} />
              <stop offset="80%" stopColor="#22d3ee" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(125,211,252,0.11)" strokeDasharray="3 8" />
          <XAxis dataKey="label" stroke="#64748b" tickLine={false} axisLine={false} />
          <YAxis stroke="#64748b" tickLine={false} axisLine={false} width={64} tickFormatter={(value) => `$${numberFormat.format(Number(value))}`} />
          <Tooltip
            contentStyle={{
              background: "#020617",
              border: "1px solid rgba(34,211,238,0.28)",
              borderRadius: "10px",
              color: "#e2e8f0"
            }}
            formatter={(value) => [`$${numberFormat.format(Number(value))}`, "Portfolio"]}
          />
          <Area type="monotone" dataKey="value" stroke="#22d3ee" strokeWidth={2.5} fill="url(#terminalEquity)" dot={false} activeDot={{ r: 5, fill: "#22d3ee" }} />
          {current ? null : null}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
