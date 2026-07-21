# AI Smart Money Meme Coin Trading Dashboard

Personal trading intelligence dashboard for watching Solana meme coin trends, tracked smart-wallet activity, paper-trading performance, AI-style trade reasoning, and Telegram notifications.

The app is intentionally **safe-mode**:

- Public DEX Screener market data is ingested into PostgreSQL for token prices, liquidity, market cap, boosts, volume, and trending token discovery.
- QuickNode is used for read-only Solana smart-wallet tracking when configured.
- PostgreSQL is the source of truth for coin, alert, wallet-tracking, and paper-trading records.
- No wallet connection.
- No private keys or seed phrases.
- No real trading.
- No automated execution.
- No financial advice.
- Paper trading uses real saved market data where available, but never places real orders.
- Mock data remains only where a live integration is not configured yet.

The architecture is modular so future integrations can be added safely without introducing wallet custody or automated trading.

## Tech Stack

Frontend:

- Next.js App Router
- React
- TypeScript
- Tailwind CSS
- shadcn-style reusable UI components
- Framer Motion-ready dependency
- Recharts

Backend:

- Node.js
- Express
- TypeScript
- PostgreSQL schema via Prisma
- DEX Screener market-data adapter and ingestion job
- QuickNode read-only smart-wallet tracking
- Fast Telegram alert pipeline with latency metrics
- Paper-trading buy/sell signal engine
- Paper-trading learning engine with manual-review guardrails
- REST API routes

## Project Structure

```text
TradingBot/
  frontend/
    app/
    components/
    lib/
  backend/
    src/
      controllers/
      routes/
      services/
      middleware/
      config/
    prisma/
  shared/
    mockData.ts
    types.ts
```

## Install

From this folder:

```bash
npm install
npm --prefix frontend install
npm --prefix backend install
```

## Run Locally

Run both apps:

```bash
npm run dev
```

Or run separately:

```bash
npm run dev:backend
npm run dev:frontend
```

Default URLs:

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000`
- Health check: `http://localhost:4000/health`

The frontend has mock-data fallbacks for non-market modules, so it can still render if mock wallet/AI services are being used.

## PostgreSQL / Prisma

The Prisma schema is defined at:

```text
backend/prisma/schema.prisma
```

Coin data is stored in PostgreSQL and refreshed from the public DEX Screener API. To prepare a local PostgreSQL database:

```bash
createdb smart_money_dashboard
cp backend/.env.example backend/.env
npm --prefix backend run db:generate
npm --prefix backend run db:migrate
npm --prefix backend run db:verify
npm --prefix backend run db:verify:schema
```

Run a manual DEX Screener ingestion pass:

```bash
npm --prefix backend run coins:ingest
```

Run cleanup manually:

```bash
npm --prefix backend run coins:cleanup
```

When the backend server starts, it also starts:

- DEX Screener ingestion every 30 seconds.
- Coin cleanup every 24 hours.

## API Routes

The backend exposes:

- `GET /api/dashboard`
- `GET /api/wallets`
- `GET /api/wallets/:id`
- `GET /api/coins`
- `GET /api/coins/:id`
- `GET /api/market`
- `GET /api/market/search?q=solana%20meme`
- `GET /api/portfolio`
- `GET /api/notifications`
- `PATCH /api/notifications/:id/read`
- `GET /api/live/tokens`
- `GET /api/live/alerts`
- `GET /api/live/status`
- `GET /api/live/pairs/:pairAddress`
- `GET /api/metrics/notification-latency`
- `POST /api/test/telegram`
- `POST /api/test/dex-token`
- `POST /api/test/send-alert`
- `GET /api/ai-decisions`
- `GET /api/settings`
- `PATCH /api/settings`
- `GET /api/learning/status`
- `GET /api/learning/performance`
- `GET /api/learning/trade-outcomes`
- `GET /api/learning/feature-performance`
- `GET /api/learning/wallet-performance`
- `GET /api/learning/suggestions`
- `GET /api/learning/configs`

`GET /api/coins` and dashboard coin cards read from PostgreSQL. The ingestion job refreshes PostgreSQL from DEX Screener. Mock fallbacks remain for areas where live services are not configured.

## Fast Telegram Alerts

Real alert docs:

```text
docs/FAST_TELEGRAM_ALERTS.md
```

Useful commands:

```bash
npm run test:dex
npm run test:telegram
npm run test:pipeline
```

The alert pipeline uses real DEX Screener data, sends Telegram before database persistence, then saves token snapshots and latency metrics to Neon. Automatic live alert discovery is disabled by default to avoid Telegram spam:

```bash
ENABLE_LIVE_ALERT_WORKER=false
```

## Paper Trading Learning

Learning docs:

```text
docs/SELF_IMPROVING_PAPER_TRADING_LEARNING.md
```

The learning engine analyzes completed paper trades, labels outcomes, scores trade quality, updates smart-wallet reliability, and creates conservative strategy suggestions. Suggestions do not place trades and do not change the active strategy without explicit confirmation.

Useful checks:

```bash
npm run test:trade-outcome-labeling
npm run test:trade-quality-score
npm run test:feature-attribution
npm run test:learning-guardrails
```

## Pages

- `/dashboard`
- `/wallets`
- `/wallets/[id]`
- `/coins`
- `/coins/[id]`
- `/notifications`
- `/portfolio`
- `/paper-trades`
- `/learning`
- `/settings`

## Safety Rules

Phase 1 includes visible safety guardrails:

- DEX Screener market data is labeled in the sidebar and dashboard.
- Auto trading is disabled.
- Paper trading is simulation-only and uses real market snapshots where available.
- Settings show DEX Screener as the only connected public data source.
- AI analysis panels state that output is mocked and not financial advice.
- No UI asks for private keys, seed phrases, or wallet credentials.
- Strategy learning is paper-only and cannot execute real orders.

Future trading execution must require:

- Manual user confirmation.
- Position size limits.
- Stop-loss settings.
- Slippage limits.
- Transaction preview.
- Paper-trading validation.
- Audit logs.

## Future Integration Roadmap

Suggested order:

1. Collect enough completed paper trades for statistically useful learning windows.
2. Improve paper-trade exit analytics and charted position history.
3. Add Birdeye token analytics if holder or risk data is needed.
4. Add Phantom wallet connection in read-only mode only if useful.
5. Add Jupiter quote previews without signing or executing trades.
6. Consider manual execution only after risk controls, confirmations, and audit logs are complete.

## Environment Files

Examples:

- `.env.example`
- `frontend/.env.example`
- `backend/.env.example`

Do not commit real keys. Do not put private API keys in frontend environment variables.
