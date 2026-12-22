# Changelog

All notable changes to `crypto-copilotkit-agent` are documented in this file.

## 0.2.0 - 2026-12-22

- Added pure zero-network `crypto-copilotkit-agent/analytics` subpath (`src/analytics.ts`) exporting `computeOrderBookImbalance`, `summariseCrossExchangeSpread`, `summariseCandles`, and `rankHyperliquidFundingExtremes`.
- Added two typed CopilotKit Runtime backend actions (`analyseCrossExchangeSpread` and `analyseHyperliquidFundingExtremes`, bringing the total to 9 actions) with matching React Generative UI renderers in `crypto-copilotkit-agent/react`.
- Added deterministic `node:test` unit test suite (`test/analytics.test.mjs`) wired into `npm test`, `prepublishOnly`, and Node 20/22 GitHub Actions CI.
- Fixed the React hook import name in `README.md` (`useCryptoCopilotTools`) and expanded `src/smoke.ts` to verify live analytics actions alongside all 10 exchanges and the Hyperliquid `allMids` WebSocket.

## 0.1.1 - 2026-12-21

- Added lazy per-exchange public Siebly REST client cache (`src/clients.ts`) with `getPublicClient()`, `getHyperliquidClient()`, `clearClientCache()`, and `publicClientCacheSize()`.
- Added input validation and exchange deduplication (`src/validation.ts`) wired across order book, ticker comparison, funding, candle, and order preview helpers.
- Hardened `src/server.ts` with `realpathSync`-guarded CLI entrypoint, `--port`/`--help`/`--version` flags, exit code `2` on unknown options or invalid ports, and CORS `OPTIONS` preflight headers.
- Expanded `src/smoke.ts` with client cache, validation/rejection, CLI flag, and CORS/404 checks alongside live 10-exchange mainnet and Hyperliquid `allMids` WebSocket verification.
- Updated `package.json` exports, clean `files` list excluding `dist/smoke.*`, and expanded documentation (`README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`).

## 0.1.0 - 2026-12-20

- Initial release with seven typed CopilotKit Runtime actions, Node HTTP server, React Generative UI hooks, and live support for all 10 active Siebly exchange SDKs.
