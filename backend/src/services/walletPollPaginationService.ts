export type WalletPollCursorState = {
  committedSignature: string | null;
  continuationBeforeSignature: string | null;
  pendingNewestSignature: string | null;
  cursorAdvanced: boolean;
};

export function resolveWalletPollCursor(input: {
  previousCommittedSignature: string | null;
  previousPendingNewestSignature: string | null;
  firstFetchedSignature: string | null;
  lastFetchedSignature: string | null;
  truncated: boolean;
}): WalletPollCursorState {
  const pendingNewest = input.previousPendingNewestSignature ?? input.firstFetchedSignature;
  if (input.truncated) {
    if (!input.lastFetchedSignature || !pendingNewest) {
      throw new Error("A truncated wallet poll requires both continuation and pending-newest signatures.");
    }
    return {
      committedSignature: input.previousCommittedSignature,
      continuationBeforeSignature: input.lastFetchedSignature,
      pendingNewestSignature: pendingNewest,
      cursorAdvanced: false
    };
  }
  return {
    committedSignature: pendingNewest ?? input.previousCommittedSignature,
    continuationBeforeSignature: null,
    pendingNewestSignature: null,
    cursorAdvanced: Boolean(pendingNewest)
  };
}
