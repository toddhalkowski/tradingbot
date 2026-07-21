# Paper Trading Readiness Audit

Date: 2026-07-18

## Bottom Line

The bot is mostly ready for cautious real-data paper trading with fake money. It is not ready for real-money automated trading.

The live data pipeline is connected, PostgreSQL is connected, Telegram works, risk gates work, paper buy/sell logic works, and the frontend builds. The biggest current gap is signal availability: the latest checks found no qualified active smart wallets and no buyable token candidates, so the bot may sit idle until better candidates appear or the strategy thresholds are adjusted.

## Readiness Scores

- Real-data paper trading: 82/100
- Learning from paper trades: 45/100 until enough completed paper trades exist
- Real-money trading: 10/100 by design; real execution is intentionally blocked

## What Passed

| Area | Result | Evidence |
|---|---:|---|
| PostgreSQL connection | Pass | `db:verify` returned `Connected to PostgreSQL` |
| Core schema verification | Pass | Existing schema verification passed for core trading tables |
| DEX Screener live data | Pass | `test:dex` fetched live Solana token/pair data |
| Telegram notifications | Pass | `test:telegram` sent successfully in 1364 ms |
| Fast alert pipeline | Pass | `test:pipeline` used live DEX data and skipped a weak token correctly |
| QuickNode RPC | Pass | RPC online with recent slot and low latency in live status check |
| QuickNode WSS configured | Pass | Live status shows WebSocket configured |
| Paper trading safety | Pass | Real trading disabled, no private key loaded, no execution paths found |
| Paper buy fill | Pass | Simulated fills include slippage and fees |
| Paper sell fill | Pass | Realized P/L math passed |
| Position monitoring | Pass | Open-position P/L math passed |
| Take profit / stop loss | Pass | TP1, stop loss, trailing stop, and emergency sell tests passed |
| Buy risk gates | Pass | Unsafe fixtures rejected |
| Position sizing | Pass | Paper position size capped at $20 |
| Portfolio API | Pass | Portfolio uses paper-trading source of truth |
| Decision debugger API | Pass | Explains rejection reasons and improvement needed |
| Build | Pass | Backend and frontend production build passed |
| Typecheck | Pass | Backend and frontend typecheck passed |

## Current Live State

- Paper account balance: $250
- Open paper positions: 0
- Closed paper positions: 0
- Current total equity: $250
- Active smart wallets tracked: 0/20
- Candidate wallets discovered: 402
- Wallets evaluated in latest rebalance: 27
- Qualified wallets in latest rebalance: 0
- Main wallet rejection reason: wallet score below 70
- Latest buy-strategy candidate: rejected
- Latest observed rejection examples: liquidity too low, low 5-minute transactions, market cap too low, pair too old

## Why It Is Not Making Trades Yet

The bot appears to be working, but the current market/wallet inputs are not clearing the gates.

Two things are happening:

1. Smart-wallet tracking has candidates, but no active wallets have qualified yet.
2. The current buy strategy is rejecting available tokens because they fail liquidity, market cap, transaction activity, or freshness rules.

That is not a backend failure. It is the strategy protecting the paper account from weak setups.

## What Must Be Enabled For Live Paper Trading

Use Node 20 when running the app.

Recommended paper-only flags:

```env
ENABLE_PAPER_TRADING=true
ENABLE_PAPER_BUY=true
ENABLE_PAPER_AUTO_BUY=true
ENABLE_PAPER_AUTO_SELL=true
ENABLE_BUY_STRATEGY_WORKER=true
ENABLE_SELL_SIGNAL_WORKER=true
ENABLE_PAIR_SNAPSHOT_WORKER=true
ENABLE_QUICKNODE_WALLET_TRACKING=true
ENABLE_REAL_TRADING=false
ENABLE_REAL_AUTO_BUY=false
ENABLE_REAL_AUTO_SELL=false
```

Optional but useful:

```env
ENABLE_STRATEGY_LEARNING=true
ENABLE_POST_TRADE_ANALYSIS=true
ENABLE_BUY_SIGNAL_TELEGRAM=true
```

## Remaining Risks

| Risk | Severity | Notes |
|---|---:|---|
| No qualified active smart wallets | High | Smart-wallet confirmation cannot help until wallet quality improves or thresholds are adjusted. |
| Learning engine has no trade history | High | It cannot get smarter until it has enough completed paper trades. |
| Schema verification script is incomplete | Medium | It verifies core tables but does not verify all newer paper/learning tables. |
| Live token names can include spam/offensive content | Medium | This is expected with raw meme coin feeds but should be filtered in UI/logs if needed. |
| Node version matters | Medium | Running backend under older Node can break `fetch`; use Node 20. |
| Strategy may be too strict for frequent paper trades | Medium | Safer, but fewer trades. Adjust gradually after observing debugger output. |
| Telegram is configured and real | Low | Good for tests, but avoid spam by keeping cooldown/dedupe enabled. |

## Recommended Next Step

Run paper trading with small fake balance and all real execution disabled. Let it collect decisions first, not necessarily trades. Watch `/decision-debugger`, `/paper-trades`, `/portfolio`, `/live-alerts`, and notification latency metrics.

Do not turn on real-money trading until there is a meaningful paper-trade history, stable drawdown behavior, and a separate reviewed execution safety layer.
