import { solanaTrackerClient } from "../src/integrations/solanaTracker/solanaTrackerClient.js";

const health = await solanaTrackerClient.getHealthStatus();

console.log(JSON.stringify({
  configured: health.configured,
  enabled: health.enabled,
  online: health.online,
  latencyMs: health.latencyMs ?? null,
  message: health.message ?? null
}, null, 2));

if (!health.configured) {
  throw new Error("SolanaTracker API key is not configured.");
}

if (health.enabled && !health.online) {
  throw new Error(health.message ?? "SolanaTracker is enabled but not responding.");
}
