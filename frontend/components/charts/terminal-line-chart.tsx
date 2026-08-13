"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartPoint } from "@shared/types";
import type { ReactElement } from "react";

const numberFormat = new Intl.NumberFormat("en-US");

export type EquityTradeMarker = {
  label: string;
  value: number;
  kind: "BUY" | "TP1" | "PARTIAL" | "EXIT";
  tooltip: string;
};

function TradeMarkerShape(props: { cx?: number; cy?: number; payload?: EquityTradeMarker }): ReactElement<SVGElement> {
  const { cx = 0, cy = 0, payload } = props;
  const color = payload?.kind === "BUY" ? "#22d3ee" : payload?.kind === "TP1" ? "#a78bfa" : payload?.kind === "PARTIAL" ? "#fbbf24" : "#fb7185";
  return (
    <g className="cursor-help">
      <title>{payload?.tooltip}</title>
      <circle cx={cx} cy={cy} r="8" fill={color} opacity="0.12" />
      <circle cx={cx} cy={cy} r="4" fill="#020617" stroke={color} strokeWidth="2" />
      <path d={`M ${cx} ${cy - 12} L ${cx} ${cy - 6}`} stroke={color} strokeWidth="1" opacity="0.8" />
    </g>
  );
}

export function TerminalLineChart({ data, baseline = data[0]?.value ?? 0, markers = [] }: { data: ChartPoint[]; baseline?: number; markers?: EquityTradeMarker[] }) {
  const current = data.at(-1)?.value ?? baseline;
  const positive = current >= baseline;
  const stroke = positive ? "#34d399" : "#fb7185";
  const gradientId = positive ? "terminalEquityPositive" : "terminalEquityNegative";
  const values = data.map((point) => point.value);
  const minimum = Math.min(...values, baseline);
  const maximum = Math.max(...values, baseline);
  const visibleRange = Math.max(maximum - minimum, 10);
  const yDomain: [number, number] = [
    Math.floor((minimum - visibleRange * 0.08) * 100) / 100,
    Math.ceil((maximum + visibleRange * 0.08) * 100) / 100
  ];

  return (
    <div className="relative h-[430px]">
      <div className="pointer-events-none absolute inset-x-8 bottom-8 top-8 rounded-full bg-emerald-400/[0.04] blur-3xl" />
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: 0, right: 18, top: 18, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.5} />
              <stop offset="55%" stopColor="#00f07a" stopOpacity={0.1} />
              <stop offset="100%" stopColor="#020617" stopOpacity={0} />
            </linearGradient>
            <filter id="equityGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <linearGradient id="equityStroke" x1="0" x2="1">
              <stop offset="0%" stopColor="#00f07a" />
              <stop offset="100%" stopColor={stroke} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(52,211,153,0.065)" strokeDasharray="2 8" vertical />
          <XAxis dataKey="label" stroke="#475569" tickLine={false} axisLine={false} minTickGap={42} tick={{ fontSize: 10 }} />
          <YAxis domain={yDomain} stroke="#475569" tickLine={false} axisLine={false} width={64} tick={{ fontSize: 11 }} tickFormatter={(value) => `$${numberFormat.format(Number(value))}`} />
          <ReferenceLine y={baseline} stroke="rgba(148,163,184,0.35)" strokeDasharray="5 7" />
          <Tooltip
            cursor={{ stroke: "rgba(0,240,122,0.32)", strokeDasharray: "4 4" }}
            contentStyle={{
              background: "rgba(2,6,23,0.94)",
              border: "1px solid rgba(0,240,122,0.3)",
              borderRadius: "14px",
              boxShadow: "0 16px 48px rgba(0,0,0,0.45)",
              color: "#e2e8f0"
            }}
            formatter={(value) => [`$${numberFormat.format(Number(value))}`, "Portfolio"]}
          />
          <Area
            type="linear"
            dataKey="value"
            stroke="url(#equityStroke)"
            strokeWidth={2.25}
            fill={`url(#${gradientId})`}
            dot={{ r: 1.65, fill: stroke, stroke: "#020617", strokeWidth: 0.75 }}
            activeDot={{ r: 5, fill: stroke, stroke: "#d1fae5", strokeWidth: 2 }}
            style={{ filter: "url(#equityGlow)" }}
          />
          <Scatter data={markers} dataKey="value" shape={<TradeMarkerShape />} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
