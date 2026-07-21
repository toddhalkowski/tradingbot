"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const colors = ["#22d3ee", "#34d399", "#f59e0b", "#a78bfa", "#f87171", "#60a5fa"];
const numberFormat = new Intl.NumberFormat("en-US");

export function FuturisticDonutChart({
  data
}: {
  data: Array<{ label: string; value: number; pnlPercent?: number }>;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <div className="relative h-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              contentStyle={{
                background: "#020617",
                border: "1px solid rgba(34,211,238,0.25)",
                borderRadius: "10px",
                color: "#e2e8f0"
              }}
            />
            <Pie data={data} dataKey="value" nameKey="label" innerRadius={70} outerRadius={100} paddingAngle={3}>
              {data.map((item, index) => (
                <Cell key={item.label} fill={colors[index % colors.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Allocated</p>
            <p className="font-mono text-xl font-semibold text-white">${numberFormat.format(Math.round(total))}</p>
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {data.map((item, index) => {
          const pct = total > 0 ? (item.value / total) * 100 : 0;
          return (
            <div key={item.label} className="flex items-center justify-between rounded-xl border border-cyan-300/10 bg-slate-950/55 px-3 py-2">
              <span className="flex items-center gap-2 text-sm text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors[index % colors.length] }} />
                {item.label}
              </span>
              <span className="font-mono text-sm text-white">{pct.toFixed(1)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
