import type { Action, Parameter } from '@copilotkit/shared';
import {
  rankHyperliquidFundingExtremes,
  summariseCrossExchangeSpread,
} from './analytics.js';
import {
  compareTickers,
  EXCHANGE_DESCRIPTORS,
  fetchHyperliquidCandles,
  fetchHyperliquidClearinghouse,
  fetchHyperliquidFunding,
  fetchHyperliquidL2Book,
  HYPERLIQUID_CANDLE_INTERVALS,
  isExchangeId,
  isHyperliquidCandleInterval,
  previewHyperliquidOrder,
} from './market.js';
import { ALL_EXCHANGES, type ExchangeId } from './types.js';

/** Keeps each action's parameter tuple literal so handler arguments are inferred from it. */
export function defineAction<const T extends Parameter[]>(action: Action<T>): Action<T> {
  return action;
}

function splitList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export const compareCryptoPricesAction = defineAction({
  name: 'compareCryptoPrices',
  description:
    'Compare live best bid, ask, mid price and spread for one coin (for example BTC or ETH) across up to 10 exchanges: Hyperliquid, Binance, Bybit, OKX, Bitget, KuCoin, Gate.io, Coinbase, Kraken and HTX.',
  parameters: [
    { name: 'symbol', type: 'string', description: 'Base asset, for example BTC, ETH or SOL', required: true },
    {
      name: 'exchanges',
      type: 'string',
      description: 'Optional comma separated exchange ids. Defaults to all: ' + ALL_EXCHANGES.join(', '),
      required: false,
    },
  ],
  handler: async ({ symbol, exchanges }) => {
    const wanted = splitList(exchanges).filter(isExchangeId);
    const list: readonly ExchangeId[] = wanted.length > 0 ? wanted : ALL_EXCHANGES;
    return compareTickers(symbol, list);
  },
});

export const analyseCrossExchangeSpreadAction = defineAction({
  name: 'analyseCrossExchangeSpread',
  description:
    'Compute cross-exchange spread analytics for a coin across up to 10 exchanges: cheapest ask venue, highest bid venue, cross-exchange spread in bps, dispersion in bps, and per-venue deviations from mean mid price.',
  parameters: [
    { name: 'symbol', type: 'string', description: 'Base asset, for example BTC, ETH or SOL', required: true },
    {
      name: 'exchanges',
      type: 'string',
      description: 'Optional comma separated exchange ids. Defaults to all: ' + ALL_EXCHANGES.join(', '),
      required: false,
    },
  ],
  handler: async ({ symbol, exchanges }) => {
    const wanted = splitList(exchanges).filter(isExchangeId);
    const list: readonly ExchangeId[] = wanted.length > 0 ? wanted : ALL_EXCHANGES;
    const comparison = await compareTickers(symbol, list);
    return summariseCrossExchangeSpread(comparison);
  },
});

export const getHyperliquidFundingAction = defineAction({
  name: 'getHyperliquidFunding',
  description:
    'Live Hyperliquid perpetual funding rates (hourly and annualised) with mark, oracle and mid prices, open interest and 24h notional volume.',
  parameters: [
    { name: 'coins', type: 'string', description: 'Optional comma separated coins, for example BTC,ETH,HYPE', required: false },
    { name: 'limit', type: 'number', description: 'Maximum rows, sorted by 24h volume (default 10)', required: false },
  ],
  handler: async ({ coins, limit }) => fetchHyperliquidFunding(splitList(coins), limit ?? 10),
});

export const analyseHyperliquidFundingExtremesAction = defineAction({
  name: 'analyseHyperliquidFundingExtremes',
  description:
    'Scan live Hyperliquid perpetual funding rates and rank the highest positive and most negative annualised funding markets with market-wide counts and average APR.',
  parameters: [
    { name: 'limit', type: 'number', description: 'Universe size sorted by 24h volume to scan (default 30, max 100)', required: false },
    { name: 'topN', type: 'number', description: 'How many extreme markets to return per side (default 5)', required: false },
  ],
  handler: async ({ limit, topN }) => {
    const universeSize = Math.min(Math.max(Math.floor(limit ?? 30), 1), 100);
    const rows = await fetchHyperliquidFunding([], universeSize);
    return rankHyperliquidFundingExtremes(rows, topN ?? 5);
  },
});

export const getHyperliquidOrderbookAction = defineAction({
  name: 'getHyperliquidOrderbook',
  description: 'Live Hyperliquid L2 order book depth for a perpetual, with best bid, best ask and spread in basis points.',
  parameters: [
    { name: 'coin', type: 'string', description: 'Perpetual coin, for example ETH', required: true },
    { name: 'depth', type: 'number', description: 'Levels per side (default 10)', required: false },
  ],
  handler: async ({ coin, depth }) => fetchHyperliquidL2Book(coin, depth ?? 10),
});

export const getHyperliquidCandlesAction = defineAction({
  name: 'getHyperliquidCandles',
  description: 'Recent OHLCV candles for a Hyperliquid perpetual.',
  parameters: [
    { name: 'coin', type: 'string', description: 'Perpetual coin, for example BTC', required: true },
    {
      name: 'interval',
      type: 'string',
      enum: HYPERLIQUID_CANDLE_INTERVALS,
      description: 'Candle interval (default 1h)',
      required: false,
    },
    { name: 'limit', type: 'number', description: 'Number of candles (default 24, max 500)', required: false },
  ],
  handler: async ({ coin, interval, limit }) => {
    const safeInterval = interval && isHyperliquidCandleInterval(interval) ? interval : '1h';
    return fetchHyperliquidCandles(coin, safeInterval, Math.min(limit ?? 24, 500));
  },
});

export const getHyperliquidPositionsAction = defineAction({
  name: 'getHyperliquidPositions',
  description:
    'Read-only Hyperliquid perpetuals clearinghouse state for any public wallet or vault address: account value, margin used, withdrawable and open positions.',
  parameters: [{ name: 'address', type: 'string', description: '0x wallet or vault address', required: true }],
  handler: async ({ address }) => fetchHyperliquidClearinghouse(address),
});

export const previewHyperliquidOrderAction = defineAction({
  name: 'previewHyperliquidOrder',
  description:
    'Dry-run preview of a Hyperliquid limit order: rounds price and size to the asset tick rules, checks leverage and minimum notional, and returns the exact submitLimitOrder request. Never signs or sends anything.',
  parameters: [
    { name: 'coin', type: 'string', description: 'Perpetual coin, for example BTC', required: true },
    { name: 'side', type: 'string', enum: ['buy', 'sell'], description: 'Order side', required: true },
    { name: 'notionalUsd', type: 'number', description: 'Order size in USD notional', required: true },
    { name: 'limitPrice', type: 'number', description: 'Optional limit price, defaults to current mark', required: false },
    { name: 'leverage', type: 'number', description: 'Optional leverage (default 1)', required: false },
  ],
  handler: async ({ coin, side, notionalUsd, limitPrice, leverage }) =>
    previewHyperliquidOrder({ coin, side, notionalUsd, limitPrice, leverage }),
});

export const listSupportedExchangesAction = defineAction({
  name: 'listSupportedExchanges',
  description: 'List the 10 exchanges this copilot can query, with the Siebly SDK package and market symbol format for each.',
  parameters: [],
  handler: async () => EXCHANGE_DESCRIPTORS,
});

/** All nine backend actions, ready for new CopilotRuntime({ actions: cryptoActions }). */
export const cryptoActions: Action<Parameter[]>[] = [
  compareCryptoPricesAction,
  analyseCrossExchangeSpreadAction,
  getHyperliquidFundingAction,
  analyseHyperliquidFundingExtremesAction,
  getHyperliquidOrderbookAction,
  getHyperliquidCandlesAction,
  getHyperliquidPositionsAction,
  previewHyperliquidOrderAction,
  listSupportedExchangesAction,
];

export const CRYPTO_ACTION_NAMES = [
  'compareCryptoPrices',
  'analyseCrossExchangeSpread',
  'getHyperliquidFunding',
  'analyseHyperliquidFundingExtremes',
  'getHyperliquidOrderbook',
  'getHyperliquidCandles',
  'getHyperliquidPositions',
  'previewHyperliquidOrder',
  'listSupportedExchanges',
] as const;

export type CryptoActionName = (typeof CRYPTO_ACTION_NAMES)[number];
