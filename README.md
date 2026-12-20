# crypto-copilotkit-agent

Strict TypeScript starter for [CopilotKit](https://github.com/CopilotKit/CopilotKit) that gives your copilot live crypto market data from 10 exchanges, with Hyperliquid as the flagship venue. It ships seven typed CopilotKit Runtime backend actions, a Node HTTP server exposing `/api/copilotkit`, and React Generative UI hooks that render each tool result in the chat.

All exchange transport, request signing, types and WebSocket handling come from the typed [Siebly](https://siebly.io) exchange SDKs ([siebly.com](https://siebly.com) | [docs.siebly.com](https://docs.siebly.com/)). There are no hardcoded exchange URLs and no raw HTTP calls to exchanges anywhere in this repo.

[![CI](https://github.com/harbourlark/crypto-copilotkit-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-copilotkit-agent/actions/workflows/ci.yml)

## What the copilot can do

| Action | Example prompt | What it returns |
| --- | --- | --- |
| `compareCryptoPrices` | "Compare BTC across every exchange" | Best bid, ask, mid, spread (bps) and latency from all 10 exchanges |
| `getHyperliquidFunding` | "Show Hyperliquid funding for BTC, ETH and HYPE" | Hourly and annualised funding, mark, oracle and mid prices, open interest, 24h volume |
| `getHyperliquidOrderbook` | "How deep is the ETH book on Hyperliquid?" | L2 bids and asks with best bid, best ask and spread |
| `getHyperliquidCandles` | "Last 24 hourly BTC candles" | OHLCV candles for any Hyperliquid perpetual |
| `getHyperliquidPositions` | "What is the HLP vault holding?" | Read-only clearinghouse state for any wallet or vault address |
| `previewHyperliquidOrder` | "Preview a 100 USD BTC buy at 3x" | Dry-run limit order rounded to tick and size rules, plus the exact `submitLimitOrder` request. Nothing is signed or sent |
| `listSupportedExchanges` | "Which exchanges can you query?" | The 10 exchanges, their SDK package and symbol format |

## Supported exchanges (all 10 Siebly SDKs)

| Exchange | ID | npm package | GitHub |
| --- | --- | --- | --- |
| Hyperliquid | `hyperliquid` | [`@siebly/hyperliquid-api`](https://docs.siebly.com/hyperliquid/) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Binance | `binance` | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | `bybit` | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | `okx` | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | `bitget` | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| KuCoin | `kucoin` | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Gate.io | `gateio` | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| Coinbase | `coinbase` | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Kraken | `kraken` | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | `htx` | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |

## Quick start

~~~bash
git clone https://github.com/harbourlark/crypto-copilotkit-agent.git
cd crypto-copilotkit-agent
npm install
cp .env.example .env   # add OPENAI_API_KEY
npm run dev            # http://localhost:4000/api/copilotkit
~~~

The server also exposes `GET /health` and `GET /api/exchanges`, and shuts down cleanly on SIGINT and SIGTERM. Without `OPENAI_API_KEY` it falls back to CopilotKit's `ExperimentalEmptyAdapter`, which is enough for health checks and wiring tests but has no LLM behind it.

## Backend: CopilotRuntime actions

~~~ts
import { CopilotRuntime, OpenAIAdapter, copilotRuntimeNodeHttpEndpoint } from '@copilotkit/runtime';
import { cryptoActions } from 'crypto-copilotkit-agent';

const handler = copilotRuntimeNodeHttpEndpoint({
  endpoint: '/api/copilotkit',
  runtime: new CopilotRuntime({ actions: cryptoActions }),
  serviceAdapter: new OpenAIAdapter({ model: 'gpt-4o-mini' }),
});
~~~

Each action is declared with `defineAction`, which keeps the parameter tuple literal so handler arguments are fully inferred from CopilotKit's own `Action` and `Parameter` types. No casts, no wrapper layers.

The same module works inside a Next.js route handler: pass `cryptoActions` to the runtime in `app/api/copilotkit/route.ts` instead of running `src/server.ts`.

## Frontend: React Generative UI

~~~tsx
import { CopilotKit } from '@copilotkit/react-core';
import { CopilotChat } from '@copilotkit/react-ui';
import { useCryptoCopilotTools, useCryptoWatchlistContext } from 'crypto-copilotkit-agent/react';

function MarketCopilot() {
  useCryptoCopilotTools({
    compareCryptoPrices: ({ result }) => <PriceTable data={result} />,
  });
  useCryptoWatchlistContext(['BTC', 'ETH', 'HYPE'], ['hyperliquid', 'binance', 'coinbase']);
  return <CopilotChat />;
}

export default function App() {
  return (
    <CopilotKit runtimeUrl="/api/copilotkit">
      <MarketCopilot />
    </CopilotKit>
  );
}
~~~

`useCryptoCopilotTools` registers a render for every backend action with `useCopilotAction`. Each renderer receives the typed result for its action (`CryptoActionResults`), and plain default cards are included so the chat shows something useful before you build your own components. `useHyperliquidAddressContext` shares a wallet or vault address via `useCopilotReadable` for read-only position lookups.

## Live mainnet smoke test (no keys needed)

~~~bash
npm run smoke
~~~

It starts the server on a random port, checks `/health`, `/api/exchanges` and the CopilotKit runtime info route, runs all seven action handlers against mainnet (10/10 exchanges for BTC, Hyperliquid funding, the ETH L2 book, BTC hourly candles, the HLP vault at `0xdfc24b077bc1425ad1dea75bcb6f8158e10df303` and a dry-run order preview), then opens a Hyperliquid `WebsocketClient` `allMids` subscription, waits for a live tick and closes the socket.

## Project layout

| File | Purpose |
| --- | --- |
| `src/market.ts` | 10-exchange price comparison and Hyperliquid funding, book, candles, clearinghouse, order preview and `allMids` stream, all via Siebly SDKs |
| `src/actions.ts` | Seven typed CopilotKit backend actions and `cryptoActions` |
| `src/server.ts` | Node HTTP server with `copilotRuntimeNodeHttpEndpoint`, `/health` and `/api/exchanges` |
| `src/react.ts` | `useCryptoCopilotTools`, typed render payloads and readable context hooks |
| `src/smoke.ts` | Live mainnet smoke test |

## Going from preview to live orders

`previewHyperliquidOrder` returns the exact request object for `RestClient.submitLimitOrder()` in [`@siebly/hyperliquid-api`](https://docs.siebly.com/hyperliquid/). To place it for real, create an authenticated client and pass that request through, ideally behind a human confirmation step in the UI (CopilotKit's `renderAndWaitForResponse` fits this well).

### API key security

- Use a dedicated Hyperliquid API (agent) wallet rather than your main wallet key. Agent wallets can trade but cannot withdraw.
- On centralised exchanges, lock every API key to a strict IP whitelist covering only your server's addresses.
- Grant each key only the minimum permissions it needs. Read-only keys are enough for market data, and withdrawal permission should never be enabled for a bot.
- Keep keys in environment variables or a secrets manager, never in client-side code or the repo.

## Links

- Siebly: [siebly.io](https://siebly.io) and [siebly.com](https://siebly.com)
- SDK documentation: [docs.siebly.com](https://docs.siebly.com/)
- Hyperliquid SDK docs: [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/)
- CopilotKit: [github.com/CopilotKit/CopilotKit](https://github.com/CopilotKit/CopilotKit)

## Licence

MIT
