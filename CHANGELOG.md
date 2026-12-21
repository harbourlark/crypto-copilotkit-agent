# Changelog

All notable changes to `crypto-copilotkit-agent` are documented in this file.

## 0.1.1 - 2026-12-21

- Added lazy per-exchange public Siebly REST client cache (`src/clients.ts`) with `getPublicClient()`, `getHyperliquidClient()`, `clearClientCache()`, and `publicClientCacheSize()`.
- Added input validation and exchange deduplication (`src/validation.ts`) wired across order book, ticker comparison, funding, candle, and order preview helpers.
- Hardened `src/server.ts` with `realpathSync`-guarded CLI entrypoint, `--port`/`--help`/`--version` flags, exit code `2` on unknown options or invalid ports, and CORS `OPTIONS` preflight headers.
- Expanded `src/smoke.ts` with client cache, validation/rejection, CLI flag, and CORS/404 checks alongside live 10-exchange mainnet and Hyperliquid `allMids` WebSocket verification.
- Updated `package.json` exports, clean `files` list excluding `dist/smoke.*`, and expanded documentation (`README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`).

## 0.1.0 - 2026-12-20

- Initial release with seven typed CopilotKit Runtime actions, Node HTTP server, React Generative UI hooks, and live support for all 10 active Siebly exchange SDKs.
