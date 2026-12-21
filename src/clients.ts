import { RestClient as HyperliquidClient } from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';
import type { ExchangeId } from './types.js';

/** Disables HTTP caching on every Siebly REST client so each quote is live. */
export const PUBLIC_REQUEST_OPTIONS = { fetchOptions: { cache: 'no-store' as const } };

export interface PublicClientMap {
  hyperliquid: HyperliquidClient;
  binance: BinanceClient;
  bybit: BybitClient;
  okx: OkxClient;
  bitget: BitgetClient;
  kucoin: KucoinSpotClient;
  gateio: GateClient;
  coinbase: CBAdvancedTradeClient;
  kraken: KrakenSpotClient;
  htx: HtxSpotClient;
}

const clientCache = new Map<string, unknown>();

function createPublicClient<E extends ExchangeId>(exchange: E): PublicClientMap[E] {
  switch (exchange) {
    case 'hyperliquid':
      return new HyperliquidClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'binance':
      return new BinanceClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'bybit':
      return new BybitClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'okx':
      return new OkxClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'bitget':
      return new BitgetClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'kucoin':
      return new KucoinSpotClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'gateio':
      return new GateClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'coinbase':
      return new CBAdvancedTradeClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'kraken':
      return new KrakenSpotClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
    case 'htx':
      return new HtxSpotClient({}, PUBLIC_REQUEST_OPTIONS) as PublicClientMap[E];
  }
}

/** Returns a lazily created, cached public Siebly REST client for an exchange. */
export function getPublicClient<E extends ExchangeId>(exchange: E): PublicClientMap[E] {
  const key = `public:${exchange}`;
  const existing = clientCache.get(key);
  if (existing) return existing as PublicClientMap[E];
  const created = createPublicClient(exchange);
  clientCache.set(key, created);
  return created;
}

/** Returns a lazily created, cached Hyperliquid REST client for mainnet or testnet. */
export function getHyperliquidClient(testnet = false): HyperliquidClient {
  const key = testnet ? 'public:hyperliquid:testnet' : 'public:hyperliquid';
  const existing = clientCache.get(key);
  if (existing) return existing as HyperliquidClient;
  const created = new HyperliquidClient({ testnet }, PUBLIC_REQUEST_OPTIONS);
  clientCache.set(key, created);
  return created;
}

/** Clears all cached public Siebly REST clients. */
export function clearClientCache(): void {
  clientCache.clear();
}

/** Number of currently cached public Siebly REST clients. */
export function publicClientCacheSize(): number {
  return clientCache.size;
}
