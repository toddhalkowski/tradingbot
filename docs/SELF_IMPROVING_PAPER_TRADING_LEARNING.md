# Self-Improving Paper Trading Learning Engine

This system learns from completed **paper trades only**. It does not execute real trades, connect private keys, request seed phrases, or promote strategy changes without guardrails.

## What It Does

- Captures entry-time feature snapshots for paper buys.
- Labels completed paper trades after exits.
- Scores trade quality from 0-100.
- Tracks performance by recent trade windows.
- Calculates feature attribution for setup quality, liquidity, momentum, smart-wallet confirmation, and risk signals.
- Updates smart-wallet feedback scores from paper trade outcomes.
- Generates conservative strategy improvement suggestions.
- Allows shadow testing suggestions without creating paper trades.
- Requires explicit confirmation before activating or rolling back strategy config versions.

## Safety Guardrails

- Real trading is always blocked by design.
- Learning cannot disable risk gates.
- Learning cannot raise learned position size above `$20`.
- Auto-promotion is disabled by default.
- Manual approval is required for config promotion by default.
- Suggestions require minimum sample size and confidence thresholds.
- Suggested config changes are capped by `MAX_CONFIG_CHANGE_PERCENT`.
- Stop-loss removal and unsafe liquidity reductions are blocked.

## Database Tables

The migration `backend/prisma/migrations/202607190001_strategy_learning_engine/migration.sql` adds:

- `strategy_config_versions`
- `trade_feature_snapshots`
- `trade_outcomes`
- `strategy_learning_runs`
- `strategy_performance_metrics`
- `feature_performance_stats`
- `wallet_signal_performance`
- `strategy_improvement_suggestions`
- `shadow_strategy_results`

## API Endpoints

- `GET /api/learning/status`
- `GET /api/learning/performance`
- `GET /api/learning/trade-outcomes`
- `GET /api/learning/feature-performance`
- `GET /api/learning/wallet-performance`
- `GET /api/learning/suggestions`
- `GET /api/learning/suggestions/:id`
- `POST /api/learning/suggestions/:id/start-shadow-test`
- `POST /api/learning/suggestions/:id/approve`
- `POST /api/learning/suggestions/:id/reject`
- `GET /api/learning/configs`
- `POST /api/learning/configs/:id/activate`
- `POST /api/learning/configs/:id/rollback`
- `POST /api/learning/run`
- `POST /api/learning/analyze-trade/:paperPositionId`

## Frontend

The `/learning` page shows:

- Learning status
- Active strategy config
- Performance windows
- Strategy suggestions
- Config versions
- Feature performance
- Smart-wallet reliability
- Recent trade outcomes

## Environment Flags

```bash
ENABLE_STRATEGY_LEARNING=true
ENABLE_POST_TRADE_ANALYSIS=true
ENABLE_SHADOW_STRATEGY_TESTING=true
ENABLE_AUTO_CONFIG_SUGGESTIONS=true
ENABLE_AUTO_CONFIG_PROMOTION=false
REQUIRE_MANUAL_APPROVAL_FOR_CONFIG_PROMOTION=true
STRATEGY_LEARNING_INTERVAL_MINUTES=30
MIN_TRADES_FOR_POST_TRADE_STATS=5
MIN_TRADES_FOR_AUTO_SUGGESTION=25
MIN_TRADES_FOR_CONFIG_PROMOTION=50
MIN_TRADES_FOR_SETUP_LEARNING=20
MIN_CONFIDENCE_FOR_SUGGESTION=70
MIN_CONFIDENCE_FOR_PROMOTION=80
MAX_CONFIG_CHANGE_PERCENT=25
LEARNING_WINDOWS=10,25,50,100
SHADOW_TEST_MIN_SIGNALS=25
SHADOW_TEST_MIN_COMPLETED_TRADES=15
MAX_POSITION_SIZE_LEARNED_USD=20
ALLOW_LEARNING_TO_CHANGE_POSITION_SIZE=false
ALLOW_LEARNING_TO_DISABLE_RISK_GATES=false
POST_TRADE_LEARNING_TELEGRAM=true
DAILY_LEARNING_SUMMARY_TELEGRAM=true
MIN_TRADES_FOR_WALLET_FEEDBACK=10
WALLET_RELIABILITY_DECAY_RATE=0.05
WALLET_RELIABILITY_GAIN_RATE=0.05
```

## Useful Commands

Use Node 20 for Prisma and production-style checks:

```bash
npx -y -p node@20 npm --prefix backend run db:migrate
npx -y -p node@20 npm --prefix backend run db:generate
npx -y -p node@20 npm --prefix backend run typecheck
npx -y -p node@20 npm --prefix frontend run typecheck
npx -y -p node@20 npm --prefix backend run build
npx -y -p node@20 npm --prefix frontend run build
```

Learning-specific tests:

```bash
npm run test:trade-outcome-labeling
npm run test:trade-quality-score
npm run test:feature-attribution
npm run test:learning-guardrails
```

## Known Limitations

- Learning quality depends on enough completed paper trades.
- Walk-forward validation is directional until the trade sample grows.
- Strategy suggestions are conservative and are not financial advice.
- Shadow testing compares strategy decisions; it does not simulate full market microstructure.
- The engine improves paper-trading filters and scoring only. It does not place real orders.
