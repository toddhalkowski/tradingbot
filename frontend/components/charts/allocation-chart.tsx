"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const colors = ["#38bdf8", "#22c55e", "#f59e0b", "#8b5cf6", "#ef4444"];

export function AllocationChart({ data }: { data: Array<{ label: string; value: number }> }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip
            contentStyle={{
              background: "#020617",
              border: "1px solid rgba(56,189,248,0.2)",
              borderRadius: "12px",
              color: "#e2e8f0"
            }}
          />
          <Pie data={data} dataKey="value" nameKey="label" innerRadius={58} outerRadius={96} paddingAngle={4}>
            {data.map((item, index) => (
              <Cell key={item.label} fill={colors[index % colors.length]} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
