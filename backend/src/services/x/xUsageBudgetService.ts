import { env } from "../../config/env.js";
import { prisma } from "../../db/client.js";

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function numberValue(value: { toString(): string } | number) {
  return Number(value.toString());
}

async function ensureUsage() {
  return prisma.xApiUsageMonth.upsert({
    where: { month: currentMonth() },
    create: { month: currentMonth() },
    update: {}
  });
}

export const xUsageBudgetService = {
  async reservePostReads(count: number) {
    const usage = await ensureUsage();
    const estimatedCost = count * env.xApiPostReadCostUsd;
    if (numberValue(usage.estimatedCostUsd) + estimatedCost > env.xApiMonthlyBudgetUsd) {
      throw new Error("X API monthly budget would be exceeded.");
    }
    await prisma.xApiUsageMonth.update({
      where: { id: usage.id },
      data: {
        postReads: { increment: count },
        estimatedCostUsd: { increment: estimatedCost }
      }
    });
    return { usageId: usage.id, reserved: count, estimatedCost };
  },

  async reconcilePostReads(reservation: { usageId: string; reserved: number }, actual: number) {
    const refundCount = Math.max(0, reservation.reserved - actual);
    if (!refundCount) return;
    await prisma.xApiUsageMonth.update({
      where: { id: reservation.usageId },
      data: {
        postReads: { decrement: refundCount },
        estimatedCostUsd: { decrement: refundCount * env.xApiPostReadCostUsd }
      }
    });
  },

  async reserveCountRequest() {
    const usage = await ensureUsage();
    if (numberValue(usage.estimatedCostUsd) + env.xApiCountRequestCostUsd > env.xApiMonthlyBudgetUsd) {
      throw new Error("X API monthly budget would be exceeded.");
    }
    await prisma.xApiUsageMonth.update({
      where: { id: usage.id },
      data: {
        countRequests: { increment: 1 },
        estimatedCostUsd: { increment: env.xApiCountRequestCostUsd }
      }
    });
  },

  async reserveUserReads(count: number) {
    const usage = await ensureUsage();
    const estimatedCost = count * env.xApiUserReadCostUsd;
    if (numberValue(usage.estimatedCostUsd) + estimatedCost > env.xApiMonthlyBudgetUsd) {
      throw new Error("X API monthly budget would be exceeded by account identity verification.");
    }
    await prisma.xApiUsageMonth.update({
      where: { id: usage.id },
      data: { userReads: { increment: count }, estimatedCostUsd: { increment: estimatedCost } }
    });
    return { usageId: usage.id, reserved: count };
  },

  async reconcileUserReads(reservation: { usageId: string; reserved: number }, actual: number) {
    const refundCount = Math.max(0, reservation.reserved - actual);
    if (!refundCount) return;
    await prisma.xApiUsageMonth.update({
      where: { id: reservation.usageId },
      data: {
        userReads: { decrement: refundCount },
        estimatedCostUsd: { decrement: refundCount * env.xApiUserReadCostUsd }
      }
    });
  },

  async recordScan() {
    const usage = await ensureUsage();
    return prisma.xApiUsageMonth.update({
      where: { id: usage.id },
      data: { scanCount: { increment: 1 } }
    });
  },

  async status() {
    const usage = await ensureUsage();
    const spent = numberValue(usage.estimatedCostUsd);
    const billed = env.xApiBilledCostUsd !== null && Number.isFinite(env.xApiBilledCostUsd)
      ? env.xApiBilledCostUsd
      : null;
    return {
      month: usage.month,
      postReads: usage.postReads,
      countRequests: usage.countRequests,
      userReads: usage.userReads,
      scanCount: usage.scanCount,
      estimatedCostUsd: spent,
      monthlyBudgetUsd: env.xApiMonthlyBudgetUsd,
      remainingBudgetUsd: Math.max(0, env.xApiMonthlyBudgetUsd - spent),
      billedCostUsd: billed,
      estimatedVsBilledDifferenceUsd: billed === null ? null : spent - billed,
      billingReconciliation: billed === null ? "NOT_CONFIGURED" : "CONFIGURED_MANUAL_ACTUAL"
    };
  }
};
