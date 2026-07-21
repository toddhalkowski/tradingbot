# DEX Screener Integration

Phase 1 now uses the public DEX Screener API for token market data. No API key is required.

## What Is Live

- Latest token profiles
- Latest boosted tokens
- Top boosted tokens
- Search-based Solana meme token discovery
- Token pair lookup by Solana token address
- Token prices
- Liquidity
- Market cap / FDV
- 24h volume
- 24h price change

## What Remains Mocked

- Smart wallet tracking
- Portfolio holdings
- Trade history
- Notifications
- AI recommendations
- Paper trading
- Any future automated execution

## Backend Routes

- `GET /api/market`
- `GET /api/market/search?q=solana%20meme`
- `GET /api/coins`
- `GET /api/coins/:tokenAddress`
- `GET /api/dashboard`

`/api/coins` and dashboard trending coins use DEX Screener when available and fall back to `shared/mockData.ts` if the API is unavailable.

## Environment

```bash
MARKET_DATA_MODE=dexscreener
DEXSCREENER_API_URL=https://api.dexscreener.com
DEXSCREENER_TIMEOUT_MS=8000
```

Set `MARKET_DATA_MODE=mock` to force local mock-only coin data.

## Safety Notes

DEX Screener is read-only market data. This integration does not connect wallets, request private keys, store seed phrases, or execute trades.
