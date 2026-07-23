import { env } from "../../config/env.js";
import { xUsageBudgetService } from "../../services/x/xUsageBudgetService.js";
import type { XRecentCountsResponse, XRecentSearchResponse } from "./xApiTypes.js";

async function fetchJson<T>(path: string) {
  if (!env.xApiBearerToken) throw new Error("X API Bearer Token is not configured.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.xApiTimeoutMs);
  try {
    const response = await fetch(`${env.xApiBaseUrl}${path}`, {
      headers: {
        accept: "application/json",
        authorization: `Bearer ${env.xApiBearerToken}`
      },
      signal: controller.signal
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = body && typeof body === "object" && "detail" in body ? String(body.detail) : "";
      throw new Error(`X API request failed: ${response.status}${detail ? ` (${detail})` : ""}`);
    }
    return body as T;
  } finally {
    clearTimeout(timeout);
  }
}

export const xApiClient = {
  isConfigured: () => Boolean(env.xApiBearerToken),
  isEnabled: () => env.xApiEnabled && Boolean(env.xApiBearerToken),

  async searchRecent(query: string, maxResults = env.xNarrativePostsPerScan) {
    const resultLimit = Math.min(20, Math.max(10, maxResults));
    const reservation = await xUsageBudgetService.reservePostReads(resultLimit);
    try {
      const params = new URLSearchParams({
        query,
        max_results: String(resultLimit),
        sort_order: "recency",
        "tweet.fields": "author_id,created_at,public_metrics"
      });
      const response = await fetchJson<XRecentSearchResponse>(`/tweets/search/recent?${params.toString()}`);
      await xUsageBudgetService.reconcilePostReads(reservation, response.data?.length ?? 0);
      return response;
    } catch (error) {
      await xUsageBudgetService.reconcilePostReads(reservation, 0);
      throw error;
    }
  },

  async countRecent(query: string) {
    await xUsageBudgetService.reserveCountRequest();
    const params = new URLSearchParams({
      query,
      granularity: "hour"
    });
    return fetchJson<XRecentCountsResponse>(`/tweets/counts/recent?${params.toString()}`);
  }
};
