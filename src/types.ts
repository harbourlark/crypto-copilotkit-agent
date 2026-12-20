import type { GetCandlesRequest, OrderSide, SubmitLimitOrderRequest } from '@siebly/hyperliquid-api';

export type ExchangeId =
  | 'hyperliquid'
  | 'binance'
  | 'bybit'
  | 'okx'
  | 'bitget'
  | 'kucoin'
  | 'gateio'
  | 'coinbase'
  | 'kraken'
  | 'htx';

export const ALL_EXCHANGES: readonly ExchangeId[] = [
  'hyperliquid',
  'binance',
  'bybit',
  'okx',
  'bitget',
  'kucoin',
  'gateio',
  'coinbase',
  'kraken',
  'htx',
];

export interface ExchangeDescriptor {
  id: ExchangeId;
  name: string;
  sdk: string;
  marketFormat: string;
}

export interface BookLevel {
  price: number;
  size: number;
}

export interface NormalizedOrderBook {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  bids: BookLevel[];
  asks: BookLevel[];
  latencyMs: number;
  timestampMs: number;
}

export interface ExchangeTicker {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  latencyMs: number;
}

export interface CompareTickersResult {
  symbol: string;
  tickers: ExchangeTicker[];
  errors: Array<{ exchange: ExchangeId; message: string }>;
}

export interface HyperliquidFundingRow {
  coin: string;
  markPrice: number;
  oraclePrice: number;
  midPrice: number | null;
  fundingRate1h: number;
  fundingRateAnnualisedPct: number;
  openInterest: number;
  dayNotionalVolumeUsd: number;
}
export interface HyperliquidL2Book {
  coin: string;
  bids: BookLevel[];
  asks: BookLevel[];
  bestBid: number | null;
  bestAsk: number | null;
  spreadBps: number | null;
  timestampMs: number;
}

export interface HyperliquidClearinghouseState {
  address: string;
  accountValue: number;
  totalNotional: number;
  totalMarginUsed: number;
  withdrawable: number;
  positions: Array<{
    coin: string;
    side: 'LONG' | 'SHORT';
    size: number;
    entryPx: number | null;
    positionValue: number;
    unrealizedPnl: number;
    leverage: string;
    liquidationPx: number | null;
  }>;
}

export type HyperliquidCandleInterval = GetCandlesRequest['interval'];

export interface HyperliquidCandle {
  openTimeMs: number;
  isoTime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  trades: number;
}

export interface HyperliquidOrderPreview {
  dryRun: true;
  coin: string;
  side: OrderSide;
  markPrice: number;
  limitPrice: number;
  size: number;
  notionalUsd: number;
  leverage: number;
  maxLeverage: number;
  initialMarginUsd: number;
  priceDistanceFromMarkPct: number;
  szDecimals: number;
  /** The exact request you would pass to RestClient.submitLimitOrder() once keys are configured. */
  request: SubmitLimitOrderRequest;
  warnings: string[];
}
