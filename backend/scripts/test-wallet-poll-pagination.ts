import { resolveWalletPollCursor } from "../src/services/walletPollPaginationService.js";

const firstPage = resolveWalletPollCursor({
  previousCommittedSignature: "old-committed",
  previousPendingNewestSignature: null,
  firstFetchedSignature: "newest-300",
  lastFetchedSignature: "continuation-001",
  truncated: true
});
if (firstPage.committedSignature !== "old-committed" || firstPage.cursorAdvanced) {
  throw new Error("A truncated poll must never advance the committed cursor.");
}
if (firstPage.pendingNewestSignature !== "newest-300" || firstPage.continuationBeforeSignature !== "continuation-001") {
  throw new Error("A truncated poll must persist resumable catch-up state.");
}

const completedCatchup = resolveWalletPollCursor({
  previousCommittedSignature: firstPage.committedSignature,
  previousPendingNewestSignature: firstPage.pendingNewestSignature,
  firstFetchedSignature: "continuation-000",
  lastFetchedSignature: "old-committed-next",
  truncated: false
});
if (completedCatchup.committedSignature !== "newest-300" || !completedCatchup.cursorAdvanced) {
  throw new Error("A completed catch-up must atomically advance to the pending newest signature.");
}
if (completedCatchup.continuationBeforeSignature || completedCatchup.pendingNewestSignature) {
  throw new Error("Completed catch-up state must be cleared.");
}

console.log("Wallet polling pagination tests passed.");
