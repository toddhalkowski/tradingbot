# Smart Wallet Tracking Fix Report

Date: 2026-07-19

## Current Status

Smart-wallet tracking is no longer stuck at `0/20`. The system now separates strict qualified wallets from lower-priority learning wallets.

Latest local verification:

| Metric | Current Value |
|---|---:|
| Active tracked wallets, including learning | 5 |
| Qualified active wallets | 0 |
| Learning-active wallets | 5 |
| Active target | 20 |
| Candidate wallets | 402 |
| Qualified candidates | 0 |
| Needs-more-data wallets | 24 |
| Needs-more-data candidates | 24 |
| Rejected candidates | 3 |
| Rejected tracked wallets | 3 |
| Active WebSocket subscriptions | 0 |
| Last ranking status | completed |

Recommended next action from status API:

> Learning wallets are active. Let them collect data; buy confirmation remains strict until wallets qualify.

## Current Environment Settings

Secrets and endpoint values were not printed or documented.

Relevant non-secret settings observed from test output/code:

| Setting | Value |
|---|---:|
| `CURRENT_ACTIVE_WALLET_TARGET` | 20 |
| `MAX_TRACKED_WALLETS` | 50 |
| `MAX_ACTIVE_WALLET_SUBSCRIPTIONS` | 20 |
| `MAX_CANDIDATES_EVALUATED_PER_RUN` | 10 |
| `CANDIDATE_EVALUATION_SIGNATURE_LIMIT` | 150 |
| `MAX_CANDIDATE_BACKFILL_SIGNATURES` | 150 |
| `MIN_TOTAL_MEME_TRADES` | 7 |
| `MIN_PARSED_CONFIDENCE` | 75 |
| `MIN_WIN_RATE` | 40 |
| `MIN_AVERAGE_TRADE_VALUE_USD` | 50 |
| `MAX_RUG_EXPOSURE_RATIO` | 0.45 |

## QuickNode Health

`npm run test:quicknode` passed.

Observed safe health output:

- RPC configured: yes
- RPC online: yes
- WSS configured: yes
- Health latency: about 207 ms during this run
- Slot returned: yes

`npm run test:quicknode-wallet -- <public wallet>` passed using a public candidate address. It returned SOL balance, SPL token account count, and recent signatures.

## Root Cause

The active wallet count stayed at 0 because the ranking system had only two practical outcomes:

- fully qualified top wallet
- rejected/paused wallet

Wallets with too little parsed meme-coin trade history were being treated too much like bad wallets. The eligibility checks also evaluated `wallet score below 70` before checking whether a wallet simply lacked enough parsed trades. That made many candidates look rejected before the tracker had enough evidence.

The rebalance flow also demoted non-selected wallets to `PAUSED`, which prevented a safe small set of incomplete wallets from staying active long enough to gather more data.

## Fixes Applied

### Wallet States

Added clearer ranking/tracking states:

- `ELITE`
- `STRONG`
- `GOOD`
- `WATCHLIST`
- `NEEDS_MORE_DATA`
- `REJECTED`
- `LEARNING_ACTIVE`

`NEEDS_MORE_DATA` means the wallet is not bad yet; it lacks enough parsed trade evidence.

`LEARNING_ACTIVE` means the tracker may watch the wallet at low priority to gather evidence, but it is not trusted as strong smart-wallet confirmation.

### Ranking Logic

Changed ranking order so incomplete wallets are labeled `NEEDS_MORE_DATA` before score-based rejection.

Hard rejection still applies for:

- low parser confidence after enough data exists
- win rate below minimum
- stale wallet activity
- average trade value too low
- rug exposure too high
- wallet score below 70 after quality gates
- blacklisted wallets

### Learning Bootstrap

Added a bounded learning-active path:

- If strict qualified wallets are not available, the system can track up to 3-5 promising incomplete wallets.
- Learning wallets are persisted as `LEARNING_ACTIVE`.
- Learning wallets are included in active polling/subscription selection.
- Learning wallets do not count as strong buy confirmation.

### Smart-Wallet Confirmation Safety

The paper buy strategy still only uses qualified/pinned wallet events for smart-wallet confirmation:

- `ACTIVE_TOP`
- `ACTIVE_TOP_150`
- `MANUAL_PINNED`

`LEARNING_ACTIVE` is intentionally excluded from the strong confirmation SQL.

### Status API

Improved `/api/wallet-tracking/status` to return:

- RPC configured/online
- WSS configured/connected
- active tracked wallet count
- qualified active wallet count
- learning active wallet count
- target active wallet count
- candidate wallet count
- qualified candidate count
- needs more data count
- rejected candidate count
- paused wallet count
- top rejection reasons
- recommended next action

### Frontend Wallet Page

Updated the wallet tracking page to explain:

- qualified active wallets
- learning active wallets
- needs-more-data wallets
- top rejection reasons
- whether QuickNode is online
- what the next action should be

This avoids making the system look broken while it is still collecting wallet evidence.

### Worker Resilience

Wallet polling/subscription queries are guarded so Neon or QuickNode outages do not crash the backend worker.

## Test Results

| Command | Result | Notes |
|---|---|---|
| `npm run test:quicknode` | Passed | RPC online, WSS configured |
| `npm run test:quicknode-wallet` | Passed after adding public wallet argument | Script requires a public wallet address |
| `npm run test:wallet-discovery-limit` | Passed | Updated test to match controlled QuickNode usage |
| `npm run test:top-wallet-selection` | Passed | Strict selection still fills 20 when qualified wallets exist |
| `npm run test:wallet-rebalance` | Passed | Created 5 learning-active wallets |
| `npm run test:wallet-tracking-status` | Passed | Shows 5 active/learning wallets and 0 qualified |
| `npm run typecheck` | Passed | Backend and frontend typechecks passed |

## Remaining Risks

- Qualified active wallets are still `0`. That is expected until the parser collects enough high-confidence meme-coin trade events.
- Active WebSocket subscriptions were `0` in the latest status. If the backend worker is not running, learning wallets will not be subscribed. Start the backend worker/dev server to collect live events.
- Parser confidence is still a limiting factor. Three wallets were hard-rejected for low parser confidence.
- Public Solana wallet activity may not map perfectly to meme-coin buy/sell intent without better DEX transaction parsing.
- QuickNode usage is controlled, but discovery/backfill still consumes RPC calls. Keep `MAX_CANDIDATES_EVALUATED_PER_RUN=10` unless you deliberately want faster discovery.

## Recommended Operating Settings

Keep the current settings for now:

```env
CURRENT_ACTIVE_WALLET_TARGET=20
MAX_TRACKED_WALLETS=50
MAX_ACTIVE_WALLET_SUBSCRIPTIONS=20
MAX_CANDIDATES_EVALUATED_PER_RUN=10
CANDIDATE_EVALUATION_SIGNATURE_LIMIT=150
MAX_CANDIDATE_BACKFILL_SIGNATURES=150
MIN_TOTAL_MEME_TRADES=7
MIN_PARSED_CONFIDENCE=75
MIN_WIN_RATE=40
MIN_AVERAGE_TRADE_VALUE_USD=50
MAX_RUG_EXPOSURE_RATIO=0.45
```

Do not loosen the quality gates until the learning wallets have collected more data.

## Next Steps

1. Start the backend and leave it running while the market is active.
2. Confirm `/api/wallet-tracking/status` shows learning wallets and eventually active subscriptions.
3. Let learning wallets collect events.
4. Re-run `npm run test:wallet-rebalance` after more events are collected.
5. Watch for wallets moving from `LEARNING_ACTIVE`/`NEEDS_MORE_DATA` into `ACTIVE_TOP`.
6. Only trust smart-wallet confirmation for paper buys once `qualifiedActiveWalletCount` is above 0.

No real trading, private keys, seed phrases, or swap execution were added.
