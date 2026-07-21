"use client";

import { useState } from "react";
import type { Settings } from "@shared/types";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";

export function SettingsForm({ settings }: { settings: Settings }) {
  const [form, setForm] = useState(settings);

  return (
    <GlassCard>
      <div className="grid gap-5 lg:grid-cols-2">
        <label className="space-y-2">
          <span className="text-sm font-medium text-slate-300">Notifications</span>
          <select
            value={form.notificationsEnabled ? "on" : "off"}
            onChange={(event) => setForm({ ...form, notificationsEnabled: event.target.value === "on" })}
            className="w-full rounded-xl border border-cyan-300/10 bg-slate-950 px-4 py-3 text-white"
          >
            <option value="on">Enabled</option>
            <option value="off">Disabled</option>
          </select>
        </label>
        <label className="space-y-2">
          <span className="text-sm font-medium text-slate-300">Risk tolerance</span>
          <select
            value={form.riskLevel}
            onChange={(event) => setForm({ ...form, riskLevel: event.target.value as Settings["riskLevel"] })}
            className="w-full rounded-xl border border-cyan-300/10 bg-slate-950 px-4 py-3 text-white"
          >
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
            <option value="Extreme">Extreme</option>
          </select>
        </label>
        <label className="space-y-2">
          <span className="text-sm font-medium text-slate-300">Max mock position size</span>
          <input
            type="number"
            value={form.maxPositionSize}
            onChange={(event) => setForm({ ...form, maxPositionSize: Number(event.target.value) })}
            className="w-full rounded-xl border border-cyan-300/10 bg-slate-950 px-4 py-3 text-white"
          />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-medium text-slate-300">Theme</span>
          <select
            value={form.theme}
            onChange={(event) => setForm({ ...form, theme: event.target.value as Settings["theme"] })}
            className="w-full rounded-xl border border-cyan-300/10 bg-slate-950 px-4 py-3 text-white"
          >
            <option value="Dark Terminal">Dark Terminal</option>
            <option value="Midnight Blue">Midnight Blue</option>
          </select>
        </label>
      </div>
      <div className="mt-6 grid gap-4 rounded-2xl border border-amber-300/20 bg-amber-400/10 p-4 md:grid-cols-2">
        <div>
          <p className="font-semibold text-amber-100">Paper trading mode</p>
          <p className="mt-1 text-sm text-amber-100/75">Visible as a future placeholder and uses mock data only.</p>
        </div>
        <div>
          <p className="font-semibold text-amber-100">Auto trading disabled</p>
          <p className="mt-1 text-sm text-amber-100/75">
            Auto trading will be enabled in a future phase after wallet integration, paper-trading validation, and risk controls are complete.
          </p>
        </div>
      </div>
      <div className="mt-6">
        <Button>Save mock settings</Button>
      </div>
    </GlassCard>
  );
}
