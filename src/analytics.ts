import type {
  BookLevel,
  CompareTickersResult,
  ExchangeId,
  HyperliquidCandle,
  HyperliquidFundingRow,
} from './types.js';

export type OrderBookBias = 'bid' | 'ask' | 'balanced';

export interface OrderBookImbalance {
  levelsEvaluated: number;
  bidVolume: number;
  askVolume: number;
  bidNotional: number;
  askNotional: number;
  /** (bidVolume - askVolume) / (bidVolume + askVolume), bounded to [-1, 1]. */
  imbalanceRatio: number;
  bias: OrderBookBias;
  bestBid: number | null;
  bestAsk: number | null;
  spreadBps: number | null;
  weightedMidPrice: number | null;
}

export interface ExchangeSpreadDeviation {
  exchange: ExchangeId;
  midPrice: number;
  spreadBps: number;
  deviationFromMeanBps: number;
}

export interface CrossExchangeSpreadSummary {
  symbol: string;
  exchangeCount: number;
  meanMidPrice: number | null;
  cheapestAsk: { exchange: ExchangeId; price: number } | null;
  highestBid: { exchange: ExchangeId; price: number } | null;
  /** (highestBid - cheapestAsk) / cheapestAsk * 10_000. Positive indicates crossed books. */
  crossSpreadBps: number | null;
  /** (maxMid - minMid) / meanMid * 10_000 across reporting exchanges. */
  dispersionBps: number | null;
  deviations: ExchangeSpreadDeviation[];
}

export interface CandleSummary {
  count: number;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  totalVolume: number;
  totalTrades: number;
  changePct: number | null;
  rangePct: number | null;
  vwap: number | null;
}

export interface FundingExtremesSummary {
  evaluatedCount: number;
  positiveCount: number;
  negativeCount: number;
  meanAnnualisedPct: number | null;
  highestPositive: HyperliquidFundingRow[];
  mostNegative: HyperliquidFundingRow[];
}

function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Computes top-of-book volume imbalance, spread, and volume-weighted mid price
 * from any normalised order book snapshot. Pure and zero-network.
 */
export function computeOrderBookImbalance(
  book: { bids: readonly BookLevel[]; asks: readonly BookLevel[] },
  levels = 10,
): OrderBookImbalance {
  const depth = Math.max(1, Math.floor(levels));
  const bids = book.bids.slice(0, depth);
  const asks = book.asks.slice(0, depth);

  let bidVolume = 0;
  let askVolume = 0;
  let bidNotional = 0;
  let askNotional = 0;

  for (const level of bids) {
    if (level.price > 0 && level.size > 0) {
      bidVolume += level.size;
      bidNotional += level.price * level.size;
    }
  }
  for (const level of asks) {
    if (level.price > 0 && level.size > 0) {
      askVolume += level.size;
      askNotional += level.price * level.size;
    }
  }

  const totalVolume = bidVolume + askVolume;
  const imbalanceRatio = totalVolume > 0 ? round((bidVolume - askVolume) / totalVolume, 6) : 0;
  const bias: OrderBookBias = imbalanceRatio > 0.1 ? 'bid' : imbalanceRatio < -0.1 ? 'ask' : 'balanced';

  const bestBid = bids[0]?.price ?? null;
  const bestAsk = asks[0]?.price ?? null;
  const spreadBps =
    bestBid !== null && bestAsk !== null && bestBid > 0
      ? round(((bestAsk - bestBid) / ((bestBid + bestAsk) / 2)) * 10_000, 4)
      : null;

  const topBidSize = bids[0]?.size ?? 0;
  const topAskSize = asks[0]?.size ?? 0;
  const weightedMidPrice =
    bestBid !== null && bestAsk !== null && topBidSize + topAskSize > 0
      ? round((bestBid * topAskSize + bestAsk * topBidSize) / (topBidSize + topAskSize), 6)
      : bestBid !== null && bestAsk !== null
        ? round((bestBid + bestAsk) / 2, 6)
        : null;

  return {
    levelsEvaluated: Math.max(bids.length, asks.length),
    bidVolume: round(bidVolume, 6),
    askVolume: round(askVolume, 6),
    bidNotional: round(bidNotional, 2),
    askNotional: round(askNotional, 2),
    imbalanceRatio,
    bias,
    bestBid,
    bestAsk,
    spreadBps,
    weightedMidPrice,
  };
}

/**
 * Summarises cross-exchange dispersion, cheapest ask, highest bid, and per-venue
 * mid-price deviations from a CompareTickersResult. Pure and zero-network.
 */
export function summariseCrossExchangeSpread(comparison: CompareTickersResult): CrossExchangeSpreadSummary {
  const valid = comparison.tickers.filter((t) => t.bestBid > 0 && t.bestAsk > 0 && t.midPrice > 0);
  if (valid.length === 0) {
    return {
      symbol: comparison.symbol,
      exchangeCount: 0,
      meanMidPrice: null,
      cheapestAsk: null,
      highestBid: null,
      crossSpreadBps: null,
      dispersionBps: null,
      deviations: [],
    };
  }

  let sumMid = 0;
  let minMid = Infinity;
  let maxMid = -Infinity;
  let cheapestAsk = { exchange: valid[0].exchange, price: valid[0].bestAsk };
  let highestBid = { exchange: valid[0].exchange, price: valid[0].bestBid };

  for (const t of valid) {
    sumMid += t.midPrice;
    if (t.midPrice < minMid) minMid = t.midPrice;
    if (t.midPrice > maxMid) maxMid = t.midPrice;
    if (t.bestAsk < cheapestAsk.price) cheapestAsk = { exchange: t.exchange, price: t.bestAsk };
    if (t.bestBid > highestBid.price) highestBid = { exchange: t.exchange, price: t.bestBid };
  }

  const meanMid = sumMid / valid.length;
  const crossSpreadBps = round(((highestBid.price - cheapestAsk.price) / cheapestAsk.price) * 10_000, 4);
  const dispersionBps = round(((maxMid - minMid) / meanMid) * 10_000, 4);

  const deviations: ExchangeSpreadDeviation[] = valid
    .map((t) => ({
      exchange: t.exchange,
      midPrice: t.midPrice,
      spreadBps: t.spreadBps,
      deviationFromMeanBps: round(((t.midPrice - meanMid) / meanMid) * 10_000, 4),
    }))
    .sort((a, b) => Math.abs(b.deviationFromMeanBps) - Math.abs(a.deviationFromMeanBps));

  return {
    symbol: comparison.symbol,
    exchangeCount: valid.length,
    meanMidPrice: round(meanMid, 6),
    cheapestAsk,
    highestBid,
    crossSpreadBps,
    dispersionBps,
    deviations,
  };
}

/**
 * Summarises a series of Hyperliquid OHLCV candles into period return, high/low
 * range, total volume, trade count, and typical-price VWAP. Pure and zero-network.
 */
export function summariseCandles(candles: readonly HyperliquidCandle[]): CandleSummary {
  if (candles.length === 0) {
    return {
      count: 0,
      open: null,
      close: null,
      high: null,
      low: null,
      totalVolume: 0,
      totalTrades: 0,
      changePct: null,
      rangePct: null,
      vwap: null,
    };
  }

  const sorted = [...candles].sort((a, b) => a.openTimeMs - b.openTimeMs);
  const open = sorted[0].open;
  const close = sorted[sorted.length - 1].close;
  let high = -Infinity;
  let low = Infinity;
  let totalVolume = 0;
  let totalTrades = 0;
  let pvSum = 0;

  for (const c of sorted) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
    totalVolume += c.volume;
    totalTrades += c.trades;
    const typicalPrice = (c.high + c.low + c.close) / 3;
    pvSum += typicalPrice * c.volume;
  }

  const changePct = open > 0 ? round(((close - open) / open) * 100, 4) : null;
  const rangePct = low > 0 ? round(((high - low) / low) * 100, 4) : null;
  const vwap = totalVolume > 0 ? round(pvSum / totalVolume, 6) : null;

  return {
    count: sorted.length,
    open,
    close,
    high,
    low,
    totalVolume: round(totalVolume, 6),
    totalTrades,
    changePct,
    rangePct,
    vwap,
  };
}

/**
 * Ranks Hyperliquid perpetual markets by highest positive and most negative
 * annualised funding rates. Pure and zero-network.
 */
export function rankHyperliquidFundingExtremes(
  rows: readonly HyperliquidFundingRow[],
  topN = 5,
): FundingExtremesSummary {
  const limit = Math.max(1, Math.floor(topN));
  if (rows.length === 0) {
    return {
      evaluatedCount: 0,
      positiveCount: 0,
      negativeCount: 0,
      meanAnnualisedPct: null,
      highestPositive: [],
      mostNegative: [],
    };
  }

  let positiveCount = 0;
  let negativeCount = 0;
  let sumApr = 0;

  for (const r of rows) {
    sumApr += r.fundingRateAnnualisedPct;
    if (r.fundingRate1h > 0) positiveCount += 1;
    else if (r.fundingRate1h < 0) negativeCount += 1;
  }

  const highestPositive = [...rows]
    .filter((r) => r.fundingRate1h > 0)
    .sort((a, b) => b.fundingRate1h - a.fundingRate1h)
    .slice(0, limit);

  const mostNegative = [...rows]
    .filter((r) => r.fundingRate1h < 0)
    .sort((a, b) => a.fundingRate1h - b.fundingRate1h)
    .slice(0, limit);

  return {
    evaluatedCount: rows.length,
    positiveCount,
    negativeCount,
    meanAnnualisedPct: round(sumApr / rows.length, 4),
    highestPositive,
    mostNegative,
  };
}
