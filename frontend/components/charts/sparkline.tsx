"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";

export function Sparkline({
  data,
  tone = "cyan"
}: {
  data: Array<{ label: string; value: number }>;
  tone?: "cyan" | "green" | "red" | "amber" | "purple";
}) {
  const color = {
    cyan: "#22d3ee",
    green: "#34d399",
    red: "#f87171",
    amber: "#f59e0b",
    purple: "#a78bfa"
  }[tone];

  return (
    <div className="h-10 w-24">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.12} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
