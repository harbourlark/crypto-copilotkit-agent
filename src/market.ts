import {
  RestClient as HyperliquidClient,
  WebsocketClient as HyperliquidWebsocketClient,
  type AllMidsResponse,
  type DefaultLogger,
  type OrderSide,
  type PerpPosition,
  type WebsocketMessageEvent,
} from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';
import {
  ALL_EXCHANGES,
  type BookLevel,
  type CompareTickersResult,
  type ExchangeDescriptor,
  type ExchangeId,
  type ExchangeTicker,
  type HyperliquidClearinghouseState,
  type HyperliquidFundingRow,
  type HyperliquidCandle,
  type HyperliquidCandleInterval,
  type HyperliquidL2Book,
  type HyperliquidOrderPreview,
  type NormalizedOrderBook,
} from './types.js';

/** Disables HTTP caching on every Siebly REST client so each quote is live. */
const requestOptions = { fetchOptions: { cache: 'no-store' as const } };

export const EXCHANGE_DESCRIPTORS: readonly ExchangeDescriptor[] = [
  { id: 'hyperliquid', name: 'Hyperliquid', sdk: '@siebly/hyperliquid-api', marketFormat: 'BTC-PERP' },
  { id: 'binance', name: 'Binance', sdk: 'binance', marketFormat: 'BTCUSDT' },
  { id: 'bybit', name: 'Bybit', sdk: 'bybit-api', marketFormat: 'BTCUSDT' },
  { id: 'okx', name: 'OKX', sdk: 'okx-api', marketFormat: 'BTC-USDT' },
  { id: 'bitget', name: 'Bitget', sdk: 'bitget-api', marketFormat: 'BTCUSDT' },
  { id: 'kucoin', name: 'KuCoin', sdk: 'kucoin-api', marketFormat: 'BTC-USDT' },
  { id: 'gateio', name: 'Gate.io', sdk: 'gateio-api', marketFormat: 'BTC_USDT' },
  { id: 'coinbase', name: 'Coinbase', sdk: 'coinbase-api', marketFormat: 'BTC-USD' },
  { id: 'kraken', name: 'Kraken', sdk: '@siebly/kraken-api', marketFormat: 'XBTUSD' },
  { id: 'htx', name: 'HTX', sdk: '@siebly/htx-api', marketFormat: 'btcusdt' },
];

export function isExchangeId(value: string): value is ExchangeId {
  return (ALL_EXCHANGES as readonly string[]).includes(value);
}

export function normalizeBase(symbol: string): string {
  return symbol
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, '');
}

function parseTupleLevels(rows: ReadonlyArray<ReadonlyArray<string | number>>): BookLevel[] {
  const levels: BookLevel[] = [];
  for (const row of rows) {
    const price = Number(row[0]);
    const size = Number(row[1]);
    if (Number.isFinite(price) && Number.isFinite(size) && price > 0 && size > 0) {
      levels.push({ price, size });
    }
  }
  return levels;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function fetchExchangeOrderBook(
  exchange: ExchangeId,
  rawSymbol: string,
  depth = 10,
): Promise<NormalizedOrderBook> {
  const base = normalizeBase(rawSymbol);
  const started = performance.now();

  switch (exchange) {
    case 'hyperliquid': {
      const client = new HyperliquidClient({}, requestOptions);
      const book = await client.getOrderBook({ coin: base });
      if (!book || !book.levels) {
        throw new Error(`No order book returned for ${base} on Hyperliquid`);
      }
      const [rawBids, rawAsks] = book.levels;
      return {
        exchange,
        market: `${base}-PERP`,
        symbol: base,
        bids: rawBids.slice(0, depth).map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        asks: rawAsks.slice(0, depth).map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'binance': {
      const client = new BinanceClient({}, requestOptions);
      const market = `${base}USDT`;
      const book = await client.getOrderBook({ symbol: market, limit: Math.min(depth, 100) });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids).slice(0, depth),
        asks: parseTupleLevels(book.asks).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'bybit': {
      const client = new BybitClient({}, requestOptions);
      const market = `${base}USDT`;
      const res = await client.getOrderbook({
        category: 'spot',
        symbol: market,
        limit: Math.min(depth, 100),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.result.b).slice(0, depth),
        asks: parseTupleLevels(res.result.a).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'okx': {
      const client = new OkxClient({}, requestOptions);
      const market = `${base}-USDT`;
      const books = await client.getOrderBook({ instId: market, sz: String(Math.min(depth, 100)) });
      const first = books[0];
      if (!first) {
        throw new Error(`No order book returned for ${market} on OKX`);
      }
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(first.bids).slice(0, depth),
        asks: parseTupleLevels(first.asks).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'bitget': {
      const client = new BitgetClient({}, requestOptions);
      const market = `${base}USDT`;
      const res = await client.getSpotOrderBookDepth({
        symbol: market,
        type: 'step0',
        limit: String(Math.min(depth, 100)),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids).slice(0, depth),
        asks: parseTupleLevels(res.data.asks).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'kucoin': {
      const client = new KucoinSpotClient({}, requestOptions);
      const market = `${base}-USDT`;
      const res = await client.getOrderBookLevel100({ symbol: market });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids).slice(0, depth),
        asks: parseTupleLevels(res.data.asks).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'gateio': {
      const client = new GateClient({}, requestOptions);
      const market = `${base}_USDT`;
      const book = await client.getSpotOrderBook({
        currency_pair: market,
        limit: Math.min(depth, 100),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids).slice(0, depth),
        asks: parseTupleLevels(book.asks).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'coinbase': {
      const client = new CBAdvancedTradeClient({}, requestOptions);
      const market = `${base}-USD`;
      const res = await client.getPublicProductBook({
        product_id: market,
        limit: Math.min(depth, 100),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: res.pricebook.bids
          .slice(0, depth)
          .map((l) => ({ price: Number(l.price), size: Number(l.size) })),
        asks: res.pricebook.asks
          .slice(0, depth)
          .map((l) => ({ price: Number(l.price), size: Number(l.size) })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'kraken': {
      const client = new KrakenSpotClient({}, requestOptions);
      const krakenBase = base === 'BTC' ? 'XBT' : base;
      const market = `${krakenBase}USD`;
      const res = await client.getOrderBook({ pair: market, count: Math.min(depth, 100) });
      const pairKey = Object.keys(res.result)[0];
      if (!pairKey) {
        throw new Error(`No order book returned for ${market} on Kraken`);
      }
      const book = res.result[pairKey];
      return {
        exchange,
        market: pairKey,
        symbol: base,
        bids: parseTupleLevels(book.bids).slice(0, depth),
        asks: parseTupleLevels(book.asks).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'htx': {
      const client = new HtxSpotClient({}, requestOptions);
      const market = `${base.toLowerCase()}usdt`;
      const res = await client.getMarketDepth({ symbol: market, type: 'step0', depth: 20 });
      return {
        exchange,
        market: market.toUpperCase(),
        symbol: base,
        bids: parseTupleLevels(res.tick.bids).slice(0, depth),
        asks: parseTupleLevels(res.tick.asks).slice(0, depth),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }
  }
}

export function bookToTicker(book: NormalizedOrderBook): ExchangeTicker {
  const bestBid = book.bids[0]?.price;
  const bestAsk = book.asks[0]?.price;
  if (bestBid === undefined || bestAsk === undefined) {
    throw new Error(`Empty order book for ${book.market} on ${book.exchange}`);
  }
  const midPrice = (bestBid + bestAsk) / 2;
  return {
    exchange: book.exchange,
    market: book.market,
    symbol: book.symbol,
    bestBid,
    bestAsk,
    midPrice,
    spreadBps: Math.round(((bestAsk - bestBid) / midPrice) * 10_000 * 100) / 100,
    latencyMs: book.latencyMs,
  };
}

export async function fetchTicker(
  exchange: ExchangeId,
  symbol: string,
  timeoutMs = 10_000,
): Promise<ExchangeTicker> {
  const book = await withTimeout(
    fetchExchangeOrderBook(exchange, symbol, 5),
    timeoutMs,
    `${exchange} ticker`,
  );
  return bookToTicker(book);
}

export async function compareTickers(
  rawSymbol: string,
  exchanges: readonly ExchangeId[] = ALL_EXCHANGES,
  timeoutMs = 10_000,
): Promise<CompareTickersResult> {
  const symbol = normalizeBase(rawSymbol);
  const settled = await Promise.allSettled(
    exchanges.map((ex) => fetchTicker(ex, symbol, timeoutMs)),
  );

  const tickers: ExchangeTicker[] = [];
  const errors: Array<{ exchange: ExchangeId; message: string }> = [];

  settled.forEach((outcome, index) => {
    const exchange = exchanges[index];
    if (outcome.status === 'fulfilled') {
      tickers.push(outcome.value);
    } else {
      const message =
        outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
      errors.push({ exchange, message });
    }
  });

  tickers.sort((a, b) => a.spreadBps - b.spreadBps);
  return { symbol, tickers, errors };
}

// Hyperliquid: funding, mark/oracle prices, L2 depth, clearinghouse state, allMids stream

function toNum(value: string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toNullableNum(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isValidEvmAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

/** Live perpetual funding rates with mark, oracle and mid prices, sorted by 24h notional volume. */
export async function fetchHyperliquidFunding(
  coins?: readonly string[],
  limit = 10,
  testnet = false,
): Promise<HyperliquidFundingRow[]> {
  const client = new HyperliquidClient({ testnet }, requestOptions);
  const [meta, contexts] = await client.getPerpAssetContexts();
  const wanted = coins && coins.length > 0 ? new Set(coins.map((c) => normalizeBase(c))) : null;

  const rows: HyperliquidFundingRow[] = [];
  meta.universe.forEach((asset, i) => {
    const ctx = contexts[i];
    if (!ctx) return;
    if (wanted && !wanted.has(asset.name.toUpperCase())) return;
    const fundingRate1h = Number(ctx.funding);
    rows.push({
      coin: asset.name,
      markPrice: Number(ctx.markPx),
      oraclePrice: Number(ctx.oraclePx),
      midPrice: toNullableNum(ctx.midPx),
      fundingRate1h,
      fundingRateAnnualisedPct: Math.round(fundingRate1h * 24 * 365 * 100 * 100) / 100,
      openInterest: Number(ctx.openInterest),
      dayNotionalVolumeUsd: Math.round(Number(ctx.dayNtlVlm)),
    });
  });

  rows.sort((a, b) => b.dayNotionalVolumeUsd - a.dayNotionalVolumeUsd);
  return rows.slice(0, limit);
}

/** Live Hyperliquid L2 order book for a perpetual coin. */
export async function fetchHyperliquidL2Book(
  rawCoin: string,
  depth = 10,
  testnet = false,
): Promise<HyperliquidL2Book> {
  const coin = normalizeBase(rawCoin);
  const client = new HyperliquidClient({ testnet }, requestOptions);
  const book = await client.getOrderBook({ coin });
  if (!book || !book.levels) {
    throw new Error(`No order book returned for ${coin} on Hyperliquid`);
  }
  const [rawBids, rawAsks] = book.levels;
  const bids = rawBids.slice(0, depth).map((l) => ({ price: Number(l.px), size: Number(l.sz) }));
  const asks = rawAsks.slice(0, depth).map((l) => ({ price: Number(l.px), size: Number(l.sz) }));
  const bestBid = bids[0]?.price ?? null;
  const bestAsk = asks[0]?.price ?? null;
  const spreadBps =
    bestBid !== null && bestAsk !== null
      ? Math.round(((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 10_000 * 100) / 100
      : null;
  return { coin, bids, asks, bestBid, bestAsk, spreadBps, timestampMs: book.time };
}

/** Read-only perpetuals clearinghouse state (equity, margin, positions) for any address or vault. */
export async function fetchHyperliquidClearinghouse(
  address: string,
  testnet = false,
): Promise<HyperliquidClearinghouseState> {
  const user = address.trim();
  if (!isValidEvmAddress(user)) {
    throw new Error(`Invalid EVM address: ${address}`);
  }
  const client = new HyperliquidClient({ testnet }, requestOptions);
  const summary = await client.getPerpAccountSummary({ user });
  const positions = summary.assetPositions
    .map(({ position }: { position: PerpPosition }) => {
      const szi = toNum(position.szi);
      return {
        coin: position.coin,
        side: szi >= 0 ? ('LONG' as const) : ('SHORT' as const),
        size: Math.abs(szi),
        entryPx: toNullableNum(position.entryPx),
        positionValue: toNum(position.positionValue),
        unrealizedPnl: toNum(position.unrealizedPnl),
        leverage: `${position.leverage.value}x ${position.leverage.type}`,
        liquidationPx: toNullableNum(position.liquidationPx),
      };
    })
    .filter((p) => p.size > 0)
    .sort((a, b) => b.positionValue - a.positionValue);

  return {
    address: user,
    accountValue: toNum(summary.marginSummary.accountValue),
    totalNotional: toNum(summary.marginSummary.totalNtlPos),
    totalMarginUsed: toNum(summary.marginSummary.totalMarginUsed),
    withdrawable: toNum(summary.withdrawable),
    positions,
  };
}

/** Current Hyperliquid mid prices for every listed coin. */
export async function fetchHyperliquidMids(testnet = false): Promise<AllMidsResponse> {
  return new HyperliquidClient({ testnet }, requestOptions).getAllMids();
}

export interface AllMidsStream {
  client: HyperliquidWebsocketClient;
  close: () => void;
}

/** Subscribes to the live Hyperliquid allMids WebSocket channel. */
export async function streamHyperliquidAllMids(options: {
  onMids: (mids: Record<string, string>) => void;
  onError?: (error: unknown) => void;
  testnet?: boolean;
}): Promise<AllMidsStream> {
  const client = new HyperliquidWebsocketClient({ testnet: options.testnet ?? false }, silentLogger);
  client.on('message', (event: WebsocketMessageEvent) => {
    if (event.channel !== 'allMids') return;
    options.onMids(event.data.mids);
  });
  client.on('exception', (err: unknown) => options.onError?.(err));
  await client.subscribe({ type: 'allMids' });
  return { client, close: () => client.closeAll() };
}

const silentLogger: DefaultLogger = {
  trace: () => {},
  info: () => {},
  error: (...params: unknown[]) => console.error(...params),
};

const INTERVAL_MS: Record<HyperliquidCandleInterval, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '8h': 28_800_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '3d': 259_200_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
};

export const HYPERLIQUID_CANDLE_INTERVALS = Object.keys(INTERVAL_MS) as HyperliquidCandleInterval[];

export function isHyperliquidCandleInterval(value: string): value is HyperliquidCandleInterval {
  return value in INTERVAL_MS;
}

/** Recent OHLCV candles for a Hyperliquid perpetual. */
export async function fetchHyperliquidCandles(
  rawCoin: string,
  interval: HyperliquidCandleInterval = '1h',
  limit = 24,
  testnet = false,
): Promise<HyperliquidCandle[]> {
  const coin = normalizeBase(rawCoin);
  const client = new HyperliquidClient({ testnet }, requestOptions);
  const endTime = Date.now();
  const startTime = endTime - INTERVAL_MS[interval] * (limit + 1);
  const rows = await client.getCandles({ coin, interval, startTime, endTime });
  return rows
    .map((c) => ({
      openTimeMs: c.t,
      isoTime: new Date(c.t).toISOString(),
      open: Number(c.o),
      high: Number(c.h),
      low: Number(c.l),
      close: Number(c.c),
      volume: Number(c.v),
      trades: c.n,
    }))
    .sort((a, b) => a.openTimeMs - b.openTimeMs)
    .slice(-limit);
}

/** Rounds a price to Hyperliquid's tick rules: at most 5 significant figures and (6 - szDecimals) decimals. */
export function roundHyperliquidPrice(price: number, szDecimals: number): number {
  const maxDecimals = Math.max(0, 6 - szDecimals);
  const sig = Number(price.toPrecision(5));
  return Number(sig.toFixed(maxDecimals));
}

export function roundHyperliquidSize(size: number, szDecimals: number): number {
  const factor = 10 ** szDecimals;
  return Math.floor(size * factor) / factor;
}

/**
 * Builds a dry-run limit order preview from live Hyperliquid metadata and mark prices.
 * Nothing is signed or sent: the returned request is shaped for RestClient.submitLimitOrder().
 */
export async function previewHyperliquidOrder(options: {
  coin: string;
  side: OrderSide;
  notionalUsd: number;
  limitPrice?: number;
  leverage?: number;
  testnet?: boolean;
}): Promise<HyperliquidOrderPreview> {
  const coin = normalizeBase(options.coin);
  if (!(options.notionalUsd > 0)) {
    throw new Error('notionalUsd must be greater than zero');
  }
  const client = new HyperliquidClient({ testnet: options.testnet ?? false }, requestOptions);
  const [meta, contexts] = await client.getPerpAssetContexts();
  const index = meta.universe.findIndex((a) => a.name.toUpperCase() === coin);
  const asset = meta.universe[index];
  const ctx = contexts[index];
  if (index < 0 || !asset || !ctx) {
    throw new Error('Unknown Hyperliquid perpetual: ' + coin);
  }

  const warnings: string[] = [];
  const markPrice = Number(ctx.markPx);
  const limitPrice = roundHyperliquidPrice(options.limitPrice ?? markPrice, asset.szDecimals);
  const size = roundHyperliquidSize(options.notionalUsd / limitPrice, asset.szDecimals);
  if (size <= 0) {
    throw new Error('Notional too small for ' + coin + ' at ' + limitPrice + ' (szDecimals ' + asset.szDecimals + ')');
  }
  const requestedLeverage = options.leverage ?? 1;
  const leverage = Math.min(Math.max(1, Math.floor(requestedLeverage)), asset.maxLeverage);
  if (leverage !== requestedLeverage) {
    warnings.push('Leverage adjusted to ' + leverage + 'x (max ' + asset.maxLeverage + 'x for ' + coin + ')');
  }
  const notionalUsd = Math.round(size * limitPrice * 100) / 100;
  if (notionalUsd < 10) {
    warnings.push('Hyperliquid rejects orders below 10 USD notional');
  }
  const priceDistanceFromMarkPct = Math.round(((limitPrice - markPrice) / markPrice) * 100 * 1000) / 1000;
  if (Math.abs(priceDistanceFromMarkPct) > 80) {
    warnings.push('Limit price is more than 80% away from mark and would be rejected');
  }

  return {
    dryRun: true,
    coin,
    side: options.side,
    markPrice,
    limitPrice,
    size,
    notionalUsd,
    leverage,
    maxLeverage: asset.maxLeverage,
    initialMarginUsd: Math.round((notionalUsd / leverage) * 100) / 100,
    priceDistanceFromMarkPct,
    szDecimals: asset.szDecimals,
    request: {
      symbol: coin,
      side: options.side,
      price: String(limitPrice),
      size: String(size),
      timeInForce: 'GTC',
    },
    warnings,
  };
}
