# Smart Wallet Discovery v2

Date: 2026-07-19

## Why v2 Exists

The first wallet discovery flow started from broad Solana wallet candidates and then tried to prove whether they were good meme-coin traders. That was safe, but slow.

Smart Wallet Discovery v2 is trade-first, with SolanaTracker as an optional candidate intelligence layer:

1. Watch DEX Screener for promising new Solana meme-coin pairs.
2. Apply the normal liquidity, volume, market cap, transaction, and chain filters.
3. If configured, ask SolanaTracker for first buyers, top traders, token-trader PnL, and token risk hints.
4. Pull a bounded number of recent token transaction signatures through QuickNode.
5. Inspect token balance changes to find probable early buyers.
6. Score buyer wallets by early-entry behavior, buy-like activity, SOL-spent evidence, pair quality, repeated hits, and SolanaTracker trader hints.
7. Save the best buyer wallets as candidates.
8. Promote only a small number into `LEARNING_ACTIVE`.
9. Graduate wallets to qualified tracking only after enough high-confidence parsed trade history exists.

This should find better wallet candidates faster without relaxing the strict smart-wallet confirmation rules.

## Current Behavior

V2 is enabled by default through:

```env
ENABLE_SMART_WALLET_DISCOVERY_V2=true
```

The existing command now uses v2 when enabled:

```bash
npm --prefix backend run wallets:discover-smart
```

Dedicated v2 test:

```bash
npm --prefix backend run test:smart-wallet-discovery-v2
```

## Safety Rules

- No real trading was added.
- No private keys are used.
- No seed phrases are requested or handled.
- No swaps are executed.
- Learning wallets do not count as strong buy confirmation.
- Paper buys still require qualified/pinned wallet confirmation before the smart-wallet signal is considered strong.

## Default Limits

These settings keep QuickNode usage controlled:

```env
WALLET_DISCOVERY_V2_MAX_PAIRS=10
WALLET_DISCOVERY_V2_SIGNATURES_PER_PAIR=10
WALLET_DISCOVERY_V2_MAX_TRANSACTIONS_PER_RUN=75
WALLET_DISCOVERY_V2_MIN_CANDIDATE_SCORE=35
MAX_CANDIDATES_EVALUATED_PER_RUN=10
CANDIDATE_EVALUATION_SIGNATURE_LIMIT=150
MAX_CANDIDATE_BACKFILL_SIGNATURES=150
SOLANA_TRACKER_ENABLED=true
SOLANA_TRACKER_MAX_REQUESTS_PER_RUN=20
SOLANA_TRACKER_WALLETS_PER_TOKEN=12
```

## SolanaTracker Layer

SolanaTracker is used as a discovery and risk hint source:

- first buyers can help find earlier wallets faster than broad chain scanning
- top traders and token PnL can surface wallets worth evaluating
- token risk hints can block obvious rugged tokens from paper-buy consideration

DEX Screener remains the market-data source for price, liquidity, volume, market cap, pair age, and pair URL. QuickNode remains the verification layer for public wallet activity. A SolanaTracker wallet is still treated as `NEEDS_MORE_DATA` or `LEARNING_ACTIVE` until QuickNode-backed parsing proves enough activity.

Safe test:

```bash
npm --prefix backend run test:solana-tracker
```

## Latest Test Result

`npm run test:smart-wallet-discovery-v2` completed successfully.

Observed result:

| Metric | Value |
|---|---:|
| Source pairs evaluated | 2 |
| Signatures scanned | 20 |
| Transaction fetches | 20 |
| Candidates discovered | 8 |
| Candidates evaluated | 8 |
| Active wallets after rebalance | 5 |
| Learning-active wallets | 5 |
| Qualified wallets | 0 |
| Rejected wallets | 3 |

Latest wallet status:

| Metric | Value |
|---|---:|
| Active tracked wallets, including learning | 5 |
| Qualified active wallets | 0 |
| Learning-active wallets | 5 |
| Candidate wallets | 410 |
| Needs-more-data wallets | 32 |
| Needs-more-data candidates | 32 |
| Rejected candidates | 3 |
| Last ranking status | completed |

## What The Numbers Mean

This is progress, not a failure:

- `5 learning-active` means the bot found better trade-first candidates and is watching them.
- `0 qualified` means the bot is still refusing to trust wallets until they have enough parsed meme-coin trade history.
- `needs more data` means the wallet is not bad yet; it has not proven enough repeatable behavior.

## When To Tune

Do not loosen the parser confidence first. Bad wallet parsing can make the bot confidently follow the wrong wallets.

If qualified wallets are still `0` after 24 hours of active market time, the safest first adjustment is:

```env
MIN_TOTAL_MEME_TRADES=5
```

Keep:

```env
MIN_PARSED_CONFIDENCE=75
MAX_CANDIDATES_EVALUATED_PER_RUN=10
```

## Future Upgrade

The fastest possible future improvement would be a wallet/trader index API such as Bitquery, Birdeye, Helius enhanced transactions, or QuickNode Streams. That would reduce the need to infer buyer wallets from raw Solana transactions.
