import { Prisma } from "@prisma/client";
import { prisma } from "../db/client.js";
import { env } from "../config/env.js";
import { runtimeSafetyService } from "./runtimeSafetyService.js";
import {
  recordHeliusRateLimit,
  recordHeliusSuccess,
  waitForHeliusRequestSlot
} from "../integrations/solanaRead/heliusRequestGovernor.js";

export type FundingSource = {
  wallet: string; funder: string | null; funderName: string | null; funderType: string | null;
  fundedAt: string | null; signature: string | null; status: "FOUND" | "NOT_FOUND" | "UNAVAILABLE";
};

export const heliusWalletIntelligenceService = {
  async fundingSource(wallet: string): Promise<FundingSource> {
    const cached = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT funder_address AS funder, funder_name AS "funderName", funder_type AS "funderType",
        funded_at AS "fundedAt", funding_signature AS signature, status
      FROM helius_wallet_funding_cache WHERE wallet_address = ${wallet}
    `;
    if (cached[0]) return { wallet, funder: cached[0].funder as string | null,
      funderName: cached[0].funderName as string | null, funderType: cached[0].funderType as string | null,
      fundedAt: cached[0].fundedAt ? new Date(cached[0].fundedAt as string).toISOString() : null,
      signature: cached[0].signature as string | null, status: cached[0].status as FundingSource["status"] };
    if (!env.heliusApiKey) return { wallet, funder: null, funderName: null, funderType: null, fundedAt: null, signature: null, status: "UNAVAILABLE" };
    const allowed = await runtimeSafetyService.reserveProviderRequest("helius", env.heliusMaxRpcRequestsPerDay,
      "ENTRY_CANDIDATE", { method: "wallet/funded-by", estimatedCredits: 100 });
    if (!allowed) return { wallet, funder: null, funderName: null, funderType: null, fundedAt: null, signature: null, status: "UNAVAILABLE" };
    const startedAt = Date.now();
    try {
      await waitForHeliusRequestSlot();
      const response = await fetch(`https://api.helius.xyz/v1/wallet/${encodeURIComponent(wallet)}/funded-by`, {
        headers: { "X-Api-Key": env.heliusApiKey }
      });
      const raw = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (response.status === 429) {
        const cooldown = recordHeliusRateLimit(response.headers.get("retry-after"));
        const error = new Error(`Helius funding source rate limited: 429; cooldown ${cooldown.cooldownMs}ms`);
        await runtimeSafetyService.providerRateLimited("helius", error).catch(() => undefined);
        return { wallet, funder: null, funderName: null, funderType: null, fundedAt: null, signature: null, status: "UNAVAILABLE" };
      }
      if (!response.ok && response.status !== 404) throw new Error(`Helius funding source failed: ${response.status}`);
      recordHeliusSuccess();
      await runtimeSafetyService.providerSuccess("helius", Date.now() - startedAt).catch(() => undefined);
      const status: FundingSource["status"] = response.status === 404 ? "NOT_FOUND" : "FOUND";
      const value: FundingSource = { wallet, funder: typeof raw.funder === "string" ? raw.funder : null,
        funderName: typeof raw.funderName === "string" ? raw.funderName : null,
        funderType: typeof raw.funderType === "string" ? raw.funderType : null,
        fundedAt: typeof raw.date === "string" ? raw.date : typeof raw.timestamp === "number" ? new Date(raw.timestamp * 1000).toISOString() : null,
        signature: typeof raw.signature === "string" ? raw.signature : null, status };
      await prisma.$executeRaw`
        INSERT INTO helius_wallet_funding_cache (wallet_address, funder_address, funder_name, funder_type,
          funded_at, funding_signature, status, raw_json)
        VALUES (${wallet}, ${value.funder}, ${value.funderName}, ${value.funderType}, ${value.fundedAt}::timestamptz,
          ${value.signature}, ${status}, ${raw as Prisma.InputJsonValue})
        ON CONFLICT (wallet_address) DO NOTHING
      `;
      return value;
    } catch (error) {
      await runtimeSafetyService.providerError("helius", error).catch(() => undefined);
      return { wallet, funder: null, funderName: null, funderType: null, fundedAt: null, signature: null, status: "UNAVAILABLE" };
    }
  }
};
