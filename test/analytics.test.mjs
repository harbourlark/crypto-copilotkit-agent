import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeOrderBookImbalance,
  rankHyperliquidFundingExtremes,
  summariseCandles,
  summariseCrossExchangeSpread,
} from '../dist/analytics.js';
import { CRYPTO_ACTION_NAMES, cryptoActions } from '../dist/actions.js';

test('computeOrderBookImbalance calculates bid bias, spread, and weighted mid', () => {
  const res = computeOrderBookImbalance(
    {
      bids: [
        { price: 100, size: 6 },
        { price: 99, size: 4 },
      ],
      asks: [
        { price: 100.2, size: 2 },
        { price: 101, size: 2 },
      ],
    },
    2,
  );
  assert.equal(res.levelsEvaluated, 2);
  assert.equal(res.bidVolume, 10);
  assert.equal(res.askVolume, 4);
  assert.equal(res.bias, 'bid');
  assert.ok(res.imbalanceRatio > 0.4);
  assert.equal(res.bestBid, 100);
  assert.equal(res.bestAsk, 100.2);
  assert.ok(res.spreadBps !== null && res.spreadBps > 19 && res.spreadBps < 20.1);
  assert.ok(res.weightedMidPrice !== null && res.weightedMidPrice > 100.1);
});

test('computeOrderBookImbalance handles empty order book safely', () => {
  const res = computeOrderBookImbalance({ bids: [], asks: [] });
  assert.equal(res.levelsEvaluated, 0);
  assert.equal(res.imbalanceRatio, 0);
  assert.equal(res.bias, 'balanced');
  assert.equal(res.spreadBps, null);
  assert.equal(res.weightedMidPrice, null);
});

test('summariseCrossExchangeSpread identifies cheapest ask, highest bid, and dispersion', () => {
  const res = summariseCrossExchangeSpread({
    symbol: 'BTC',
    tickers: [
      { exchange: 'hyperliquid', market: 'BTC', symbol: 'BTC', bestBid: 100020, bestAsk: 100030, midPrice: 100025, spreadBps: 1, latencyMs: 12 },
      { exchange: 'binance', market: 'BTCUSDT', symbol: 'BTC', bestBid: 99990, bestAsk: 100000, midPrice: 99995, spreadBps: 1, latencyMs: 15 },
      { exchange: 'okx', market: 'BTC-USDT', symbol: 'BTC', bestBid: 100000, bestAsk: 100010, midPrice: 100005, spreadBps: 1, latencyMs: 18 },
    ],
    errors: [],
  });
  assert.equal(res.exchangeCount, 3);
  assert.equal(res.cheapestAsk?.exchange, 'binance');
  assert.equal(res.cheapestAsk?.price, 100000);
  assert.equal(res.highestBid?.exchange, 'hyperliquid');
  assert.equal(res.highestBid?.price, 100020);
  assert.equal(res.crossSpreadBps, 2);
  assert.ok(res.dispersionBps !== null && res.dispersionBps > 2.9 && res.dispersionBps < 3.1);
  assert.equal(res.deviations.length, 3);
});

test('summariseCrossExchangeSpread handles empty tickers', () => {
  const res = summariseCrossExchangeSpread({ symbol: 'ETH', tickers: [], errors: [] });
  assert.equal(res.exchangeCount, 0);
  assert.equal(res.meanMidPrice, null);
  assert.equal(res.cheapestAsk, null);
  assert.equal(res.highestBid, null);
});

test('summariseCandles sorts chronologically and computes return, range, and VWAP', () => {
  const res = summariseCandles([
    { openTimeMs: 2000, isoTime: '2026-12-22T01:00:00Z', open: 105, high: 112, low: 104, close: 110, volume: 20, trades: 50 },
    { openTimeMs: 1000, isoTime: '2026-12-22T00:00:00Z', open: 100, high: 106, low: 98, close: 105, volume: 10, trades: 30 },
  ]);
  assert.equal(res.count, 2);
  assert.equal(res.open, 100);
  assert.equal(res.close, 110);
  assert.equal(res.high, 112);
  assert.equal(res.low, 98);
  assert.equal(res.totalVolume, 30);
  assert.equal(res.totalTrades, 80);
  assert.equal(res.changePct, 10);
  assert.ok(res.vwap !== null && res.vwap > 105 && res.vwap < 110);
});

test('summariseCandles handles empty candle array', () => {
  const res = summariseCandles([]);
  assert.equal(res.count, 0);
  assert.equal(res.vwap, null);
  assert.equal(res.changePct, null);
});

test('rankHyperliquidFundingExtremes separates positive and negative funding', () => {
  const res = rankHyperliquidFundingExtremes(
    [
      { coin: 'BTC', markPrice: 90000, oraclePrice: 90000, midPrice: 90000, fundingRate1h: 0.0002, fundingRateAnnualisedPct: 175.2, openInterest: 1000, dayNotionalVolumeUsd: 1e9 },
      { coin: 'ETH', markPrice: 3000, oraclePrice: 3000, midPrice: 3000, fundingRate1h: -0.0001, fundingRateAnnualisedPct: -87.6, openInterest: 2000, dayNotionalVolumeUsd: 5e8 },
      { coin: 'HYPE', markPrice: 25, oraclePrice: 25, midPrice: 25, fundingRate1h: 0.0005, fundingRateAnnualisedPct: 438, openInterest: 500, dayNotionalVolumeUsd: 2e8 },
    ],
    2,
  );
  assert.equal(res.evaluatedCount, 3);
  assert.equal(res.positiveCount, 2);
  assert.equal(res.negativeCount, 1);
  assert.equal(res.highestPositive[0]?.coin, 'HYPE');
  assert.equal(res.highestPositive[1]?.coin, 'BTC');
  assert.equal(res.mostNegative[0]?.coin, 'ETH');
});

test('cryptoActions registers all nine typed CopilotKit actions', () => {
  assert.equal(cryptoActions.length, 9);
  assert.equal(CRYPTO_ACTION_NAMES.length, 9);
  const names = cryptoActions.map((a) => a.name);
  assert.deepEqual(names, [...CRYPTO_ACTION_NAMES]);
});
