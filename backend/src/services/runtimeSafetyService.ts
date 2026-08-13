import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../db/client.js";
import { env } from "../config/env.js";
import { telegramClient } from "../integrations/telegram/telegramClient.js";
import { logger } from "../utils/logger.js";

export const runtimeOwnerId = `${process.env.RAILWAY_REPLICA_ID ?? "local"}:${process.pid}:${randomUUID()}`;
const lastWorkerAlarmAt = new Map<string, number>();
export type ProviderRequestPriority =
  | "OPEN_POSITION_SAFETY"
  | "ENTRY_CANDIDATE"
  | "QUALIFIED_WALLET"
  | "GENERAL_ENRICHMENT";

const priorityBudgetFraction: Record<ProviderRequestPriority, number> = {
  OPEN_POSITION_SAFETY: 1,
  ENTRY_CANDIDATE: 0.85,
  QUALIFIED_WALLET: 0.65,
  GENERAL_ENRICHMENT: 0.4
};

const workerExpectedIntervalMs: Record<string, () => number> = {
  "buy-strategy": () => Math.max(5, env.buyStrategyIntervalSeconds) * 1_000,
  "paper-position-monitor": () => Math.max(5, env.paperPositionMonitorIntervalSeconds) * 1_000,
  "paper-buy": () => 10_000,
  "notification-outbox": () => 1_000,
  "token-discovery": () => Math.max(30_000, env.alertDiscoveryIntervalMs),
  "pair-snapshot": () => Math.max(5_000, env.pairSnapshotIntervalMs),
  "sell-signal": () => Math.max(5_000, env.sellSignalEvaluationIntervalMs),
  "wallet-tracking": () => Math.max(env.walletTrackingPollIntervalMs, 15 * 60_000),
  "strategy-learning": () => Math.max(1, env.strategyLearningIntervalMinutes) * 60_000
  ,"wallet-edge-experiment": () => 60_000
};

export function getWorkerFreshnessPolicy(workerName: string) {
  const expectedIntervalMs = workerExpectedIntervalMs[workerName]?.() ?? 5 * 60_000;
  const safetyAllowanceMs = Math.max(60_000, Math.min(15 * 60_000, Math.round(expectedIntervalMs * 0.25)));
  return { expectedIntervalMs, safetyAllowanceMs, staleAfterMs: expectedIntervalMs + safetyAllowanceMs };
}

export const runtimeSafetyService = {
  async acquireCooldown(cooldownName: string, ttlSeconds: number, metadata: Record<string, unknown> = {}) {
    const leaseName = `cooldown:${cooldownName}`;
    const rows = await prisma.$queryRaw<Array<{ ownerId: string }>>`
      INSERT INTO worker_leases (lease_name, owner_id, expires_at, metadata_json)
      VALUES (${leaseName}, ${runtimeOwnerId}, now() + make_interval(secs => ${ttlSeconds}),
        ${metadata as Prisma.InputJsonValue})
      ON CONFLICT (lease_name) DO UPDATE SET
        owner_id = EXCLUDED.owner_id,
        acquired_at = now(),
        heartbeat_at = now(),
        expires_at = EXCLUDED.expires_at,
        metadata_json = EXCLUDED.metadata_json
      WHERE worker_leases.expires_at <= now()
      RETURNING owner_id AS "ownerId"
    `;
    return rows[0]?.ownerId === runtimeOwnerId;
  },

  async acquirePrimaryLease(ttlSeconds = 60) {
    const rows = await prisma.$queryRaw<Array<{ ownerId: string }>>`
      INSERT INTO worker_leases (lease_name, owner_id, expires_at, metadata_json)
      VALUES ('trading-runtime-primary', ${runtimeOwnerId}, now() + make_interval(secs => ${ttlSeconds}),
        ${{
          railwayDeploymentId: process.env.RAILWAY_DEPLOYMENT_ID ?? null,
          railwayReplicaId: process.env.RAILWAY_REPLICA_ID ?? null
        } as Prisma.InputJsonValue})
      ON CONFLICT (lease_name) DO UPDATE SET
        owner_id = EXCLUDED.owner_id,
        acquired_at = CASE WHEN worker_leases.owner_id = EXCLUDED.owner_id THEN worker_leases.acquired_at ELSE now() END,
        heartbeat_at = now(),
        expires_at = EXCLUDED.expires_at,
        metadata_json = EXCLUDED.metadata_json
      WHERE worker_leases.expires_at < now() OR worker_leases.owner_id = EXCLUDED.owner_id
      RETURNING owner_id AS "ownerId"
    `;
    return rows[0]?.ownerId === runtimeOwnerId;
  },

  async renewPrimaryLease(ttlSeconds = 60) {
    const changed = await prisma.$executeRaw`
      UPDATE worker_leases
      SET heartbeat_at = now(), expires_at = now() + make_interval(secs => ${ttlSeconds})
      WHERE lease_name = 'trading-runtime-primary' AND owner_id = ${runtimeOwnerId}
    `;
    return changed === 1;
  },

  async heartbeat(workerName: string, status: "RUNNING" | "OK" | "ERROR", details: Record<string, unknown> = {}) {
    await prisma.$executeRaw`
      INSERT INTO worker_heartbeats (
        worker_name, owner_id, status, last_started_at, last_succeeded_at,
        last_failed_at, last_heartbeat_at, consecutive_failures, details_json
      ) VALUES (
        ${workerName}, ${runtimeOwnerId}, ${status},
        CASE WHEN ${status} = 'RUNNING' THEN now() END,
        CASE WHEN ${status} = 'OK' THEN now() END,
        CASE WHEN ${status} = 'ERROR' THEN now() END,
        now(), CASE WHEN ${status} = 'ERROR' THEN 1 ELSE 0 END,
        ${details as Prisma.InputJsonValue}
      )
      ON CONFLICT (worker_name) DO UPDATE SET
        owner_id = EXCLUDED.owner_id,
        status = EXCLUDED.status,
        last_started_at = CASE WHEN EXCLUDED.status = 'RUNNING' THEN now() ELSE worker_heartbeats.last_started_at END,
        last_succeeded_at = CASE WHEN EXCLUDED.status = 'OK' THEN now() ELSE worker_heartbeats.last_succeeded_at END,
        last_failed_at = CASE WHEN EXCLUDED.status = 'ERROR' THEN now() ELSE worker_heartbeats.last_failed_at END,
        last_heartbeat_at = now(),
        consecutive_failures = CASE WHEN EXCLUDED.status = 'ERROR'
          THEN worker_heartbeats.consecutive_failures + 1 ELSE 0 END,
        details_json = EXCLUDED.details_json
    `;
  },

  async reserveProviderRequest(
    provider: string,
    limit: number,
    priority: ProviderRequestPriority = "GENERAL_ENRICHMENT",
    usage: { method?: string; estimatedCredits?: number } = {}
  ) {
    const estimatedCredits = Math.max(1, Math.ceil(usage.estimatedCredits ?? 1));
    const method = usage.method ?? "unknown";
    const allowedAtPriority = Math.max(0, Math.floor(limit * priorityBudgetFraction[priority]));
    const rows = await prisma.$queryRaw<Array<{
      requestCount: number;
      budgetExhausted: boolean;
      allowed: boolean;
    }>>`
      INSERT INTO provider_usage_daily (
        provider, budget_limit, request_count, external_request_count,
        budget_blocked_count, budget_exhausted, last_request_allowed,
        open_position_request_count, entry_candidate_request_count,
        qualified_wallet_request_count, enrichment_request_count,
        estimated_credit_count, method_usage_json
      )
      VALUES (
        ${provider}, ${limit}, CASE WHEN ${allowedAtPriority > 0} THEN 1 ELSE 0 END,
        CASE WHEN ${allowedAtPriority > 0} THEN 1 ELSE 0 END,
        CASE WHEN ${allowedAtPriority > 0} THEN 0 ELSE 1 END, ${limit <= 0},
        ${allowedAtPriority > 0},
        CASE WHEN ${priority} = 'OPEN_POSITION_SAFETY' AND ${allowedAtPriority > 0} THEN 1 ELSE 0 END,
        CASE WHEN ${priority} = 'ENTRY_CANDIDATE' AND ${allowedAtPriority > 0} THEN 1 ELSE 0 END,
        CASE WHEN ${priority} = 'QUALIFIED_WALLET' AND ${allowedAtPriority > 0} THEN 1 ELSE 0 END,
        CASE WHEN ${priority} = 'GENERAL_ENRICHMENT' AND ${allowedAtPriority >= estimatedCredits} THEN 1 ELSE 0 END,
        CASE WHEN ${allowedAtPriority >= estimatedCredits} THEN ${estimatedCredits} ELSE 0 END,
        CASE WHEN ${allowedAtPriority >= estimatedCredits}
          THEN jsonb_build_object(${method}, jsonb_build_object('requests', 1, 'estimatedCredits', ${estimatedCredits}))
          ELSE '{}'::jsonb END
      )
      ON CONFLICT (provider, usage_date) DO UPDATE SET
        budget_limit = EXCLUDED.budget_limit,
        request_count = provider_usage_daily.request_count +
          CASE WHEN provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN 1 ELSE 0 END,
        external_request_count = provider_usage_daily.external_request_count +
          CASE WHEN provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN 1 ELSE 0 END,
        budget_blocked_count = provider_usage_daily.budget_blocked_count +
          CASE WHEN provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN 0 ELSE 1 END,
        open_position_request_count = provider_usage_daily.open_position_request_count +
          CASE WHEN ${priority} = 'OPEN_POSITION_SAFETY' AND provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN 1 ELSE 0 END,
        entry_candidate_request_count = provider_usage_daily.entry_candidate_request_count +
          CASE WHEN ${priority} = 'ENTRY_CANDIDATE' AND provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN 1 ELSE 0 END,
        qualified_wallet_request_count = provider_usage_daily.qualified_wallet_request_count +
          CASE WHEN ${priority} = 'QUALIFIED_WALLET' AND provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN 1 ELSE 0 END,
        enrichment_request_count = provider_usage_daily.enrichment_request_count +
          CASE WHEN ${priority} = 'GENERAL_ENRICHMENT' AND provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN 1 ELSE 0 END,
        estimated_credit_count = provider_usage_daily.estimated_credit_count +
          CASE WHEN provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority} THEN ${estimatedCredits} ELSE 0 END,
        method_usage_json = CASE WHEN provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority}
          THEN jsonb_set(provider_usage_daily.method_usage_json, ARRAY[${method}],
            jsonb_build_object(
              'requests', COALESCE((provider_usage_daily.method_usage_json -> ${method} ->> 'requests')::int, 0) + 1,
              'estimatedCredits', COALESCE((provider_usage_daily.method_usage_json -> ${method} ->> 'estimatedCredits')::int, 0) + ${estimatedCredits}
            ), true)
          ELSE provider_usage_daily.method_usage_json END,
        budget_exhausted = provider_usage_daily.estimated_credit_count >= EXCLUDED.budget_limit,
        last_request_allowed = provider_usage_daily.estimated_credit_count + ${estimatedCredits} <= ${allowedAtPriority},
        updated_at = now()
      RETURNING request_count AS "requestCount", budget_exhausted AS "budgetExhausted",
        last_request_allowed AS "allowed"
    `;
    const state = rows[0];
    const allowed = Boolean(state?.allowed);
    if (!allowed) {
      await this.sendProviderAlarm(provider, `Daily request budget exhausted (${state?.requestCount ?? 0}/${limit}).`);
      return false;
    }
    if (state.requestCount >= Math.floor(limit * 0.8)) {
      await this.sendProviderAlarm(provider, `Daily request budget reached ${state.requestCount}/${limit}.`);
    }
    return true;
  },

  async providerSuccess(provider: string, latencyMs: number) {
    const latency = Math.max(0, Math.round(latencyMs));
    await prisma.$executeRaw`
      UPDATE provider_usage_daily
      SET last_success_at = now(), latency_total_ms = latency_total_ms + ${latency},
        latency_sample_count = latency_sample_count + 1,
        latency_max_ms = GREATEST(latency_max_ms, ${latency}), updated_at = now()
      WHERE provider = ${provider} AND usage_date = CURRENT_DATE
    `;
  },

  async providerCacheHit(provider: string) {
    await prisma.$executeRaw`
      INSERT INTO provider_usage_daily (provider, cache_hit_count)
      VALUES (${provider}, 1)
      ON CONFLICT (provider, usage_date) DO UPDATE SET
        cache_hit_count = provider_usage_daily.cache_hit_count + 1,
        updated_at = now()
    `;
  },

  async providerError(provider: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const providerLimitReached = /daily request limit|quota exceeded|rate limit.*day|insufficient credits/i.test(message);
    await prisma.$executeRaw`
      UPDATE provider_usage_daily
      SET error_count = error_count + 1,
        provider_failure_count = provider_failure_count + 1,
        budget_exhausted = budget_exhausted OR ${providerLimitReached},
        last_error = ${message.slice(0, 500)}, updated_at = now()
      WHERE provider = ${provider} AND usage_date = CURRENT_DATE
    `;
    if (providerLimitReached) {
      await this.sendProviderAlarm(provider, `Provider reported its account limit: ${message.slice(0, 240)}`);
    }
  },

  async providerRateLimited(provider: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.$executeRaw`
      UPDATE provider_usage_daily
      SET error_count = error_count + 1,
        rate_limit_count = rate_limit_count + 1,
        last_rate_limit_at = now(),
        last_error = ${message.slice(0, 500)}, updated_at = now()
      WHERE provider = ${provider} AND usage_date = CURRENT_DATE
    `;
  },

  async providerProcessingFailure(provider: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.$executeRaw`
      INSERT INTO provider_usage_daily (provider, processing_failure_count, last_error)
      VALUES (${provider}, 1, ${message.slice(0, 500)})
      ON CONFLICT (provider, usage_date) DO UPDATE SET
        processing_failure_count = provider_usage_daily.processing_failure_count + 1,
        last_error = EXCLUDED.last_error, updated_at = now()
    `;
  },

  async sendProviderAlarm(provider: string, message: string) {
    const changed = await prisma.$executeRaw`
      UPDATE provider_usage_daily
      SET alarm_sent_at = now()
      WHERE provider = ${provider} AND usage_date = CURRENT_DATE
        AND (alarm_sent_at IS NULL OR alarm_sent_at < now() - interval '6 hours')
    `;
    if (!changed) return;
    logger.warn("[PROVIDER_BUDGET_ALARM]", { provider, message });
    if (!env.enableRuntimeAlarmTelegram) return;
    const text = `⚠️ Provider budget alarm\n\n${provider}: ${message}`
      .replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
    await telegramClient.sendMessage(text).catch(() => undefined);
  },

  async checkWorkerAlarms() {
    const workers = await prisma.$queryRaw<Array<{
      workerName: string;
      status: string;
      lastHeartbeatAt: Date;
      consecutiveFailures: number;
    }>>`
      SELECT worker_name AS "workerName", status, last_heartbeat_at AS "lastHeartbeatAt",
        consecutive_failures AS "consecutiveFailures"
      FROM worker_heartbeats
      WHERE owner_id = ${runtimeOwnerId}
    `;
    const now = Date.now();
    for (const worker of workers) {
      const { staleAfterMs } = getWorkerFreshnessPolicy(worker.workerName);
      const stale = now - worker.lastHeartbeatAt.getTime() > staleAfterMs;
      const unhealthy = stale || worker.status === "ERROR" || worker.consecutiveFailures >= 2;
      if (!unhealthy) continue;
      const lastAlarm = lastWorkerAlarmAt.get(worker.workerName) ?? 0;
      if (now - lastAlarm < 6 * 60 * 60_000) continue;
      lastWorkerAlarmAt.set(worker.workerName, now);
      const reason = stale
        ? `heartbeat is ${Math.round((now - worker.lastHeartbeatAt.getTime()) / 60_000)} minutes old`
        : `${worker.consecutiveFailures} consecutive failure(s)`;
      logger.warn("[WORKER_HEARTBEAT_ALARM]", { worker: worker.workerName, reason });
      if (!env.enableRuntimeAlarmTelegram) continue;
      const text = `⚠️ Worker health alarm\n\n${worker.workerName}: ${reason}`
        .replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
      await telegramClient.sendMessage(text).catch(() => undefined);
    }
  },

  startAlarmMonitor(intervalMs = 5 * 60_000) {
    const timer = setInterval(() => {
      void this.checkWorkerAlarms().catch((error) => {
        logger.warn("[WORKER_ALARM_CHECK_FAILED]", {
          error: error instanceof Error ? error.message : String(error)
        });
      });
    }, intervalMs);
    return timer;
  },

  async status() {
    const [leases, workerRows, providers, notificationOutboxRows] = await Promise.all([
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT lease_name AS "leaseName", owner_id AS "ownerId", heartbeat_at AS "heartbeatAt",
          expires_at AS "expiresAt", expires_at > now() AS active
        FROM worker_leases ORDER BY lease_name
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT worker_name AS "workerName", owner_id AS "ownerId", status,
          last_heartbeat_at AS "lastHeartbeatAt", last_succeeded_at AS "lastSucceededAt",
          last_failed_at AS "lastFailedAt", consecutive_failures AS "consecutiveFailures",
          details_json AS details
        FROM worker_heartbeats ORDER BY worker_name
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT provider, usage_date AS "usageDate", request_count AS "requestCount",
          error_count AS "errorCount", budget_limit AS "budgetLimit",
          external_request_count AS "externalRequestCount",
          cache_hit_count AS "cacheHitCount",
          budget_blocked_count AS "budgetBlockedCount",
          provider_failure_count AS "providerFailureCount",
          open_position_request_count AS "openPositionRequestCount",
          entry_candidate_request_count AS "entryCandidateRequestCount",
          qualified_wallet_request_count AS "qualifiedWalletRequestCount",
          enrichment_request_count AS "enrichmentRequestCount",
          budget_exhausted AS "budgetExhausted", last_error AS "lastError"
        FROM provider_usage_daily WHERE usage_date = CURRENT_DATE ORDER BY provider
      `,
      prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT
          count(*) FILTER (WHERE status IN ('PENDING', 'RETRY', 'PROCESSING'))::int AS "pendingCount",
          count(*) FILTER (WHERE status = 'FAILED')::int AS "failedCount",
          count(*) FILTER (WHERE status = 'DELIVERED' AND delivered_at >= now() - interval '24 hours')::int AS "delivered24h",
          min(created_at) FILTER (WHERE status IN ('PENDING', 'RETRY', 'PROCESSING')) AS "oldestPendingAt"
        FROM notification_outbox
      `
    ]);
    const now = Date.now();
    const workers = workerRows.map((worker) => {
      const policy = getWorkerFreshnessPolicy(String(worker.workerName));
      const lastHeartbeatAt = new Date(worker.lastHeartbeatAt as string | Date);
      const heartbeatAgeMs = Math.max(0, now - lastHeartbeatAt.getTime());
      return { ...worker, ...policy, heartbeatAgeMs, stale: heartbeatAgeMs > policy.staleAfterMs };
    });
    return {
      ownerId: runtimeOwnerId,
      leases,
      workers,
      providers,
      notificationOutbox: notificationOutboxRows[0] ?? {
        pendingCount: 0, failedCount: 0, delivered24h: 0, oldestPendingAt: null
      }
    };
  }
};
