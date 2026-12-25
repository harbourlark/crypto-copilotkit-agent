# crypto-copilotkit-agent

[![npm version](https://img.shields.io/npm/v/crypto-copilotkit-agent.svg)](https://www.npmjs.com/package/crypto-copilotkit-agent)
[![CI](https://github.com/harbourlark/crypto-copilotkit-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-copilotkit-agent/actions/workflows/ci.yml)
[![Node.js >=20](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

Strict TypeScript starter for [CopilotKit](https://github.com/CopilotKit/CopilotKit) that gives your copilot live crypto market data across 10 exchanges, with Hyperliquid as the flagship venue. It ships nine typed CopilotKit Runtime backend actions, a pure zero-network `crypto-copilotkit-agent/analytics` subpath, a hardened Node HTTP server exposing `/api/copilotkit` with CORS and CLI flags, lazy cached Siebly SDK REST clients, input validation, and React Generative UI hooks that render each tool result directly inside the chat.

All exchange transport, request signing, types, and WebSocket handling come from the typed [Siebly](https://siebly.io) exchange SDKs ([siebly.com](https://siebly.com) | [docs.siebly.com](https://docs.siebly.com/) | [Hyperliquid docs](https://docs.siebly.com/hyperliquid/)). There are no hardcoded exchange URLs and no raw HTTP calls to exchanges anywhere in this repository.

## Architecture

```text
+-------------------------------------------------------------------+
| React Frontend (@copilotkit/react-core + crypto-copilotkit-agent/react)
|   - useCryptoCopilotTools() renders typed cards for all 9 actions
+---------------------------------+---------------------------------+
                                  | POST /api/copilotkit (CORS enabled)
                                  v
+-------------------------------------------------------------------+
| Node HTTP Server (src/server.ts)                                  |
|   - CopilotRuntime + OpenAIAdapter (or ExperimentalEmptyAdapter)  |
|   - GET /health, GET /api/exchanges, POST /api/copilotkit         |
+---------------------------------+---------------------------------+
                                  | 9 typed CopilotKit actions (src/actions.ts + src/analytics.ts)
                                  v
+-------------------------------------------------------------------+
| Market Layer + Validation + Lazy Client Cache                     |
|   - src/validation.ts (symbol, range, EVM address, exchange dedupe)
|   - src/clients.ts (cached public Siebly REST clients per venue)  |
|   - src/market.ts (10-exchange spread fan-out + Hyperliquid WS)   |
+---------------------------------+---------------------------------+
                                  | Typed Siebly SDKs (zero raw fetch)
                                  v
   Hyperliquid | Binance | Bybit | OKX | Bitget | KuCoin | Gate.io | Coinbase | Kraken | HTX
```

## What the copilot can do

| Action | Example prompt | What it returns |
| --- | --- | --- |
| `compareCryptoPrices` | "Compare BTC across every exchange" | Best bid, ask, mid, spread (bps), and latency across all 10 exchanges |
| `analyseCrossExchangeSpread` | "Where is BTC cheapest to buy and highest to sell across all 10 exchanges?" | Cheapest ask venue, highest bid venue, cross-exchange spread (bps), dispersion (bps), and per-venue deviations |
| `getHyperliquidFunding` | "Show Hyperliquid funding rates for BTC, ETH, SOL, and HYPE" | 1h funding rate, annualised APR %, mark/oracle prices, open interest, and 24h notional volume |
| `analyseHyperliquidFundingExtremes` | "Rank the most extreme Hyperliquid funding rates right now" | Highest positive and most negative annualised funding markets with market-wide counts and average APR |
| `getHyperliquidOrderbook` | "Show me the Hyperliquid L2 book for ETH" | Normalised L2 bids, asks, best bid/ask, and spread (bps) |
| `getHyperliquidCandles` | "Fetch 24 hourly BTC candles on Hyperliquid" | OHLCV candles and trade counts for any supported interval |
| `getHyperliquidPositions` | "Inspect the HLP vault positions on Hyperliquid" | Read-only clearinghouse equity, margin used, withdrawable balance, and open positions |
| `previewHyperliquidOrder` | "Preview a $100 3x BTC long on Hyperliquid" | Dry-run `SubmitLimitOrderRequest` rounded to Hyperliquid tick/size rules with margin and safety warnings |
| `listSupportedExchanges` | "Which crypto exchanges do you support?" | All 10 active Siebly SDKs and their market formats |

## Quick start

```bash
git clone https://github.com/harbourlark/crypto-copilotkit-agent.git
cd crypto-copilotkit-agent
npm install
npm run smoke
```

`npm run smoke` runs end-to-end against live mainnet endpoints across all 10 exchanges plus the live Hyperliquid `allMids` WebSocket with zero API keys required.

### Start the CopilotKit Runtime server

```bash
npm run build
OPENAI_API_KEY=sk-... node dist/server.js --port 4000
```

If `OPENAI_API_KEY` is omitted, the server boots with CopilotKit's `ExperimentalEmptyAdapter` for local endpoint and action testing.

CLI options:

- `--port <number>` or `-p <number>`: port to listen on (defaults to `PORT` env var or `4000`)
- `--help` or `-h`: print usage and endpoint summary
- `--version` or `-v`: print package version
- Unknown flags or invalid ports exit with status code `2`.

HTTP endpoints:

- `POST /api/copilotkit`: CopilotKit Runtime GraphQL/JSON endpoint with all 9 crypto actions
- `GET /api/exchanges`: JSON list of all 10 supported exchanges and their Siebly SDKs
- `GET /health`: health check returning active adapter name and registered action names

## Library and React Generative UI usage

### Backend (Node.js / Express / Next.js)

```ts
import {
  createCryptoCopilotServer,
  compareTickers,
  fetchHyperliquidFunding,
  streamHyperliquidAllMids,
} from 'crypto-copilotkit-agent';

const server = createCryptoCopilotServer({ corsOrigin: 'http://localhost:3000' });
server.listen(4000);

const comparison = await compareTickers('BTC');
const funding = await fetchHyperliquidFunding(['BTC', 'ETH', 'SOL', 'HYPE'], 4);
const stream = await streamHyperliquidAllMids({
  onMids: (mids) => console.log('BTC mid:', mids.BTC),
});
stream.close();
```

### Pure zero-network analytics (`crypto-copilotkit-agent/analytics`)

```ts
import {
  computeOrderBookImbalance,
  summariseCrossExchangeSpread,
  summariseCandles,
  rankHyperliquidFundingExtremes,
} from 'crypto-copilotkit-agent/analytics';

const imbalance = computeOrderBookImbalance(orderbook, 10);
const spreadSummary = summariseCrossExchangeSpread(comparison);
const candleSummary = summariseCandles(candles);
const fundingExtremes = rankHyperliquidFundingExtremes(fundingRows, 5);
```

### Frontend (React + CopilotKit)

```tsx
import { CopilotKit } from '@copilotkit/react-core';
import { useCryptoCopilotTools } from 'crypto-copilotkit-agent/react';

function TradingCopilot() {
  useCryptoCopilotTools();
  return null;
}

export function App() {
  return (
    <CopilotKit runtimeUrl="http://localhost:4000/api/copilotkit">
      <TradingCopilot />
    </CopilotKit>
  );
}
```

## Supported exchanges (all 10 active Siebly SDKs)

| Exchange | Siebly SDK | GitHub | Docs |
| --- | --- | --- | --- |
| Hyperliquid | [`@siebly/hyperliquid-api`](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) | [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/) |
| Binance | [`binance`](https://www.npmjs.com/package/binance) | [sieblyio/binance](https://github.com/sieblyio/binance) | [docs.siebly.com/binance/](https://docs.siebly.com/binance/) |
| Bybit | [`bybit-api`](https://www.npmjs.com/package/bybit-api) | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) | [docs.siebly.com/bybit/](https://docs.siebly.com/bybit/) |
| OKX | [`okx-api`](https://www.npmjs.com/package/okx-api) | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) | [docs.siebly.com/okx/](https://docs.siebly.com/okx/) |
| Bitget | [`bitget-api`](https://www.npmjs.com/package/bitget-api) | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) | [docs.siebly.com/bitget/](https://docs.siebly.com/bitget/) |
| KuCoin | [`kucoin-api`](https://www.npmjs.com/package/kucoin-api) | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) | [docs.siebly.com/kucoin/](https://docs.siebly.com/kucoin/) |
| Gate.io | [`gateio-api`](https://www.npmjs.com/package/gateio-api) | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) | [docs.siebly.com/gateio/](https://docs.siebly.com/gateio/) |
| Coinbase | [`coinbase-api`](https://www.npmjs.com/package/coinbase-api) | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) | [docs.siebly.com/coinbase/](https://docs.siebly.com/coinbase/) |
| Kraken | [`@siebly/kraken-api`](https://www.npmjs.com/package/@siebly/kraken-api) | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) | [docs.siebly.com/kraken/](https://docs.siebly.com/kraken/) |
| HTX | [`@siebly/htx-api`](https://www.npmjs.com/package/@siebly/htx-api) | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) | [docs.siebly.com/htx/](https://docs.siebly.com/htx/) |

Explore the full SDK catalogue at [siebly.io](https://siebly.io) and [siebly.com](https://siebly.com).

## Security and API key hygiene

- Out of the box, every action in this repository uses public read-only market data and dry-run order previews. No exchange API keys or private keys are needed.
- If you extend this starter with authenticated trading or account actions, always lock exchange API keys to strict IP whitelists and grant only the minimum permissions required (never enable withdrawals on bot or copilot keys).
- For Hyperliquid order placement, use a dedicated Hyperliquid API wallet (agent wallet) rather than your main wallet private key, and keep all signing on the server side away from browser bundles.
- See [SECURITY.md](./SECURITY.md) for reporting vulnerabilities.

## Troubleshooting

- **One exchange times out during `compareCryptoPrices`**: `compareTickers` uses `Promise.allSettled` with a configurable per-venue timeout (default `10000` ms), so healthy exchanges still return while the slow venue is reported in `errors`.
- **CORS errors from a local React dev server**: Set `CORS_ORIGIN=http://localhost:3000` (or pass `{ corsOrigin }` to `createCryptoCopilotServer`).
- **Node version error**: Node.js 20+ is required for native `fetch` and `performance.now()`.

## Related Siebly starters

- [hyperliquid-api-mcp](https://github.com/harbourlark/hyperliquid-api-mcp): Hyperliquid MCP server for Claude, Cursor, and MCP clients
- [crypto-exchange-mcp-server](https://github.com/harbourlark/crypto-exchange-mcp-server): Multi-exchange MCP server covering all 10 Siebly SDKs
- [crypto-cloudflare-agent](https://github.com/harbourlark/crypto-cloudflare-agent): Cloudflare Agents SDK starter for Hyperliquid and 10 exchanges
- [crypto-ai-sdk-tools](https://github.com/harbourlark/crypto-ai-sdk-tools): Vercel AI SDK typed tools for live crypto market data
- [tradingview-crypto-webhook](https://github.com/harbourlark/tradingview-crypto-webhook): TradingView webhook server routed through Siebly SDKs

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md). Licensed under MIT.
