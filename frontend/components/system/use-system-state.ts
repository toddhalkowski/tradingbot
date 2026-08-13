"use client";

import { useEffect, useState } from "react";

export type SystemVisualState = "monitoring" | "evaluating" | "learning" | "error" | "idle";

const API_URL = "/backend-api";

export function useSystemState() {
  const [state, setState] = useState<SystemVisualState>("monitoring");
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let active = true;
    const update = async () => {
      try {
        const response = await fetch(`${API_URL}/system/runtime-safety`, { cache: "no-store" });
        if (!response.ok) throw new Error("offline");
        const payload = await response.json() as {
          workers?: Array<{ workerName: string; status: string; stale: boolean; lastHeartbeatAt?: string | null }>;
          providers?: Array<{ providerFailureCount?: number; budgetBlockedCount?: number }>;
        };
        if (!active) return;
        const workers = payload.workers ?? [];
        const failed = workers.some((worker) => !["OK", "RUNNING"].includes(worker.status));
        const activelyRunning = workers.some((worker) => worker.status === "RUNNING");
        const fresh = (name: string, seconds: number) => workers.some((worker) =>
          worker.workerName === name &&
          worker.lastHeartbeatAt &&
          Date.now() - new Date(worker.lastHeartbeatAt).getTime() < seconds * 1_000
        );
        setOnline(true);
        setState(
          failed ? "error"
            : activelyRunning || fresh("paper-buy", 8) || fresh("buy-strategy", 25) ? "evaluating"
              : fresh("strategy-learning", 45) ? "learning"
                : workers.length === 0 ? "idle"
                  : "monitoring"
        );
      } catch {
        if (!active) return;
        setOnline(false);
        setState("error");
      }
    };
    void update();
    const timer = window.setInterval(update, 12_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return { state, online };
}
