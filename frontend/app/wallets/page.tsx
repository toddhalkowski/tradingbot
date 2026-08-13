import { WalletTable } from "@/components/wallets/wallet-table";
import { GlassCard } from "@/components/ui/glass-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { api } from "@/lib/api/client";

export default async function WalletsPage() {
  const [wallets, walletStatus, candidates] = await Promise.all([
    api.wallets(),
    api.walletTrackingStatus(),
    api.walletCandidates()
  ]);
  const candidatePreview = candidates.slice(0, 8);
  const hasLearningWallets = walletStatus.learningActiveWalletCount > 0;
  const solanaRpcOnline = walletStatus.rpc.online || walletStatus.rpc.rpcOnline;
  const solanaTrackerOnline = walletStatus.solanaTracker?.online ?? false;
  const solanaTrackerConfigured = walletStatus.solanaTracker?.configured ?? false;
  const solanaTrackerEnabled = walletStatus.solanaTracker?.enabled ?? false;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.28em] text-cyan-200/70">Smart wallets</p>
        <h2 className="mt-2 text-3xl font-semibold text-white">Smart Wallets</h2>
        <p className="mt-3 max-w-2xl text-slate-400">
          Tracking qualified Solana meme coin wallets for paper-trade confirmation. SolanaTracker can surface trader candidates and token-risk hints, while the active Solana read provider verifies public wallet activity before any wallet becomes trusted.
        </p>
        {walletStatus.activeTrackedWalletCount < walletStatus.currentActiveWalletTarget ? (
          <p className="mt-2 max-w-3xl text-sm text-amber-100/80">
            {walletStatus.qualifiedActiveWalletCount} wallets currently qualify for strict top-wallet tracking.
            {hasLearningWallets ? ` ${walletStatus.learningActiveWalletCount} learning wallet${walletStatus.learningActiveWalletCount === 1 ? "" : "s"} are being watched at lower priority while more data is gathered.` : " The system will not treat incomplete wallets as strong confirmation."}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <StatusBadge label={`Active + learning: ${walletStatus.activeTrackedWalletCount} / ${walletStatus.currentActiveWalletTarget}`} tone={walletStatus.activeTrackedWalletCount > 0 ? "green" : "slate"} />
          <StatusBadge label={`Qualified active: ${walletStatus.qualifiedActiveWalletCount}`} tone={walletStatus.qualifiedActiveWalletCount > 0 ? "green" : "slate"} />
          <StatusBadge label={`Learning active: ${walletStatus.learningActiveWalletCount}`} tone={walletStatus.learningActiveWalletCount > 0 ? "cyan" : "slate"} />
          <StatusBadge label={`Qualified candidates: ${walletStatus.qualifiedCandidateCount}`} tone="green" />
          <StatusBadge label={`Needs more data: ${walletStatus.needsMoreDataWalletCount + walletStatus.needsMoreDataCandidateCount}`} tone="amber" />
          <StatusBadge label={`Rejected candidates: ${walletStatus.rejectedCandidateCount}`} tone="amber" />
          <StatusBadge label={`Future max: ${walletStatus.maxTrackedWallets}`} tone="cyan" />
          <StatusBadge label={`Discovery: ${walletStatus.discovery?.version ?? "legacy"}`} tone="cyan" />
          <StatusBadge label={`Paused: ${walletStatus.pausedWalletCount}`} tone="slate" />
          <StatusBadge label={solanaRpcOnline ? "Solana RPC online" : "Solana RPC offline"} tone={solanaRpcOnline ? "green" : "slate"} />
          <StatusBadge label={solanaTrackerOnline ? "SolanaTracker online" : solanaTrackerEnabled ? "SolanaTracker offline" : solanaTrackerConfigured ? "SolanaTracker disabled" : "SolanaTracker missing"} tone={solanaTrackerOnline ? "green" : solanaTrackerConfigured ? "amber" : "slate"} />
          <StatusBadge label={walletStatus.lastRankingRun?.finishedAt ? `Last ranking: ${walletStatus.lastRankingRun.finishedAt.slice(0, 16).replace("T", " ")}` : "Ranking not run yet"} tone="amber" />
        </div>
      </div>
      <GlassCard>
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-cyan-200/70">Tracking health</p>
            <h3 className="mt-2 text-xl font-semibold text-white">What the wallet tracker is doing</h3>
            <p className="mt-2 text-sm text-slate-400">
              {walletStatus.recommendedNextAction ?? "Keep discovery and ranking running until enough wallet activity has been parsed."}
            </p>
            {walletStatus.discovery ? (
              <p className="mt-3 text-xs text-slate-500">
                Discovery scans up to {walletStatus.discovery.maxPairs} filtered pairs, {walletStatus.discovery.signaturesPerPair} signatures per pair, and {walletStatus.discovery.maxTransactionsPerRun} transaction fetches per run.
              </p>
            ) : null}
            <p className="mt-3 text-xs text-slate-500">
              SolanaTracker status: {walletStatus.solanaTracker?.message ?? (solanaTrackerOnline ? "Online and available for trader discovery." : "Not checked.")} DEX Screener remains the market-data source for price, liquidity, volume, and market cap.
            </p>
          </div>
          <div className="rounded-2xl border border-cyan-300/10 bg-slate-950/60 p-4">
            <p className="text-sm font-semibold text-white">Top rejection reasons</p>
            <div className="mt-3 space-y-2">
              {(walletStatus.topRejectionReasons ?? []).length > 0 ? walletStatus.topRejectionReasons?.slice(0, 4).map((item) => (
                <div key={item.reason} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-slate-400">{item.reason}</span>
                  <span className="font-mono text-slate-200">{item.count}</span>
                </div>
              )) : (
                <p className="text-sm text-slate-500">No hard rejection reasons recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </GlassCard>
      <GlassCard>
        <WalletTable wallets={wallets} />
      </GlassCard>
      <GlassCard>
        <div className="mb-4">
          <p className="text-sm uppercase tracking-[0.22em] text-cyan-200/70">Candidate review</p>
          <h3 className="mt-2 text-xl font-semibold text-white">Candidate Wallets</h3>
          <p className="mt-2 text-sm text-slate-400">
            Candidates may come from SolanaTracker trader data or DEX Screener trade-first discovery, then get evaluated with recent on-chain signatures. Incomplete wallets are labeled needs more data instead of rejected, and a few may be learning-active while the parser gathers more evidence.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-950/80 text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Meme Trades</th>
                <th className="px-4 py-3">Parser Confidence</th>
                <th className="px-4 py-3">Rejection Reason</th>
                <th className="px-4 py-3">Last Evaluated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan-300/10">
              {candidatePreview.length > 0 ? candidatePreview.map((candidate) => (
                <tr key={candidate.id} className="bg-slate-950/35">
                  <td className="px-4 py-3 font-mono text-slate-300">{candidate.address.slice(0, 6)}...{candidate.address.slice(-6)}</td>
                  <td className="px-4 py-3 font-mono text-white">{candidate.preliminaryScore}/100</td>
                  <td className="px-4 py-3"><StatusBadge label={candidate.evaluationStatus} tone={candidate.evaluationStatus === "QUALIFIED" ? "green" : candidate.evaluationStatus === "NEEDS_MORE_DATA" ? "cyan" : candidate.evaluationStatus === "REJECTED" ? "amber" : "slate"} /></td>
                  <td className="px-4 py-3 text-slate-300">{candidate.memeTradeCount}</td>
                  <td className="px-4 py-3 text-slate-300">{candidate.parserConfidenceAvg ?? "N/A"}</td>
                  <td className="px-4 py-3 text-slate-400">{candidate.rejectionReason ?? candidate.evaluationError ?? "Under review"}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{candidate.lastEvaluatedAt ? candidate.lastEvaluatedAt.slice(0, 16).replace("T", " ") : "Not evaluated"}</td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No candidate wallets have been evaluated yet. Run bounded discovery to start building the top-20 list.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
