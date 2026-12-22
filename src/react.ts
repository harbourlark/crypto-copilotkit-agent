import { createElement, type ReactElement } from 'react';
import { useCopilotAction, useCopilotReadable } from '@copilotkit/react-core';
import type { CrossExchangeSpreadSummary, FundingExtremesSummary } from './analytics.js';
import type {
  CompareTickersResult,
  ExchangeDescriptor,
  ExchangeId,
  HyperliquidCandle,
  HyperliquidClearinghouseState,
  HyperliquidFundingRow,
  HyperliquidL2Book,
  HyperliquidOrderPreview,
} from './types.js';
import type { CryptoActionName } from './actions.js';

/** The JSON each backend action returns, keyed by action name. */
export interface CryptoActionResults {
  compareCryptoPrices: CompareTickersResult;
  analyseCrossExchangeSpread: CrossExchangeSpreadSummary;
  getHyperliquidFunding: HyperliquidFundingRow[];
  analyseHyperliquidFundingExtremes: FundingExtremesSummary;
  getHyperliquidOrderbook: HyperliquidL2Book;
  getHyperliquidCandles: HyperliquidCandle[];
  getHyperliquidPositions: HyperliquidClearinghouseState;
  previewHyperliquidOrder: HyperliquidOrderPreview;
  listSupportedExchanges: readonly ExchangeDescriptor[];
}

export type CryptoToolStatus = 'inProgress' | 'executing' | 'complete';

export interface CryptoToolRenderState<K extends CryptoActionName> {
  name: K;
  status: CryptoToolStatus;
  result: CryptoActionResults[K] | undefined;
}

export type CryptoToolRenderer<K extends CryptoActionName> = (state: CryptoToolRenderState<K>) => ReactElement;

export type CryptoToolRenderers = { [K in CryptoActionName]?: CryptoToolRenderer<K> };

function fmt(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined ? 'n/a' : value.toLocaleString('en-GB', { maximumFractionDigits: digits });
}

function card(title: string, rows: string[]): ReactElement {
  return createElement(
    'div',
    { className: 'crypto-tool-card' },
    createElement('strong', null, title),
    createElement('ul', null, ...rows.map((row, i) => createElement('li', { key: i }, row))),
  );
}

/** Plain default cards, so the starter renders something useful before you add your own components. */
export const defaultCryptoRenderers: { [K in CryptoActionName]: CryptoToolRenderer<K> } = {
  compareCryptoPrices: ({ status, result }) =>
    !result
      ? card('Comparing prices', [status])
      : card(result.symbol + ' across ' + result.tickers.length + ' exchanges', [
          ...result.tickers.map((t) => t.exchange + ': ' + fmt(t.midPrice) + ' (' + fmt(t.spreadBps) + ' bps)'),
          ...result.errors.map((e) => e.exchange + ': ' + e.message),
        ]),
  analyseCrossExchangeSpread: ({ status, result }) =>
    !result
      ? card('Analysing cross-exchange spread', [status])
      : card(result.symbol + ' spread across ' + result.exchangeCount + ' exchanges', [
          'Mean mid: ' + fmt(result.meanMidPrice),
          'Cheapest ask: ' + (result.cheapestAsk ? result.cheapestAsk.exchange + ' @ ' + fmt(result.cheapestAsk.price) : 'n/a'),
          'Highest bid: ' + (result.highestBid ? result.highestBid.exchange + ' @ ' + fmt(result.highestBid.price) : 'n/a'),
          'Cross spread: ' + fmt(result.crossSpreadBps) + ' bps | Dispersion: ' + fmt(result.dispersionBps) + ' bps',
        ]),
  getHyperliquidFunding: ({ status, result }) =>
    !result
      ? card('Loading funding', [status])
      : card('Hyperliquid funding', result.map((r) => r.coin + ': ' + fmt(r.fundingRateAnnualisedPct) + '% APR, mark ' + fmt(r.markPrice))),
  analyseHyperliquidFundingExtremes: ({ status, result }) =>
    !result
      ? card('Ranking Hyperliquid funding extremes', [status])
      : card('Hyperliquid funding extremes (' + result.evaluatedCount + ' markets)', [
          'Positive: ' + result.positiveCount + ' | Negative: ' + result.negativeCount + ' | Mean APR: ' + fmt(result.meanAnnualisedPct) + '%',
          ...result.highestPositive.slice(0, 3).map((r) => 'High ' + r.coin + ': ' + fmt(r.fundingRateAnnualisedPct) + '% APR'),
          ...result.mostNegative.slice(0, 3).map((r) => 'Low ' + r.coin + ': ' + fmt(r.fundingRateAnnualisedPct) + '% APR'),
        ]),
  getHyperliquidOrderbook: ({ status, result }) =>
    !result
      ? card('Loading order book', [status])
      : card(result.coin + ' order book', ['Bid ' + fmt(result.bestBid), 'Ask ' + fmt(result.bestAsk), 'Spread ' + fmt(result.spreadBps) + ' bps']),
  getHyperliquidCandles: ({ status, result }) =>
    !result
      ? card('Loading candles', [status])
      : card(result.length + ' candles', result.slice(-5).map((c) => c.isoTime + ' close ' + fmt(c.close))),
  getHyperliquidPositions: ({ status, result }) =>
    !result
      ? card('Loading account', [status])
      : card(result.address, [
          'Account value ' + fmt(result.accountValue),
          ...result.positions.slice(0, 10).map((p) => p.coin + ' ' + p.side + ' ' + fmt(p.size, 4)),
        ]),
  previewHyperliquidOrder: ({ status, result }) =>
    !result
      ? card('Building preview', [status])
      : card('Dry run: ' + result.side + ' ' + result.size + ' ' + result.coin + ' @ ' + result.limitPrice, [
          'Notional ' + fmt(result.notionalUsd) + ' USD at ' + result.leverage + 'x',
          ...result.warnings,
        ]),
  listSupportedExchanges: ({ status, result }) =>
    !result ? card('Loading exchanges', [status]) : card('Supported exchanges', result.map((e) => e.name + ' (' + e.sdk + ')')),
};

function useRenderBackendAction<K extends CryptoActionName>(name: K, renderer: CryptoToolRenderer<K>): void {
  useCopilotAction({
    name,
    available: 'disabled',
    render: ({ status, result }) => {
      const typed: CryptoActionResults[K] | undefined = status === 'complete' ? result : undefined;
      return renderer({ name, status, result: typed });
    },
  });
}

/**
 * Registers Generative UI renderers for every backend crypto action.
 * Call it once inside a component wrapped in <CopilotKit runtimeUrl="/api/copilotkit">.
 */
export function useCryptoCopilotTools(overrides: CryptoToolRenderers = {}): void {
  const r = { ...defaultCryptoRenderers, ...overrides };
  useRenderBackendAction('compareCryptoPrices', r.compareCryptoPrices);
  useRenderBackendAction('analyseCrossExchangeSpread', r.analyseCrossExchangeSpread);
  useRenderBackendAction('getHyperliquidFunding', r.getHyperliquidFunding);
  useRenderBackendAction('analyseHyperliquidFundingExtremes', r.analyseHyperliquidFundingExtremes);
  useRenderBackendAction('getHyperliquidOrderbook', r.getHyperliquidOrderbook);
  useRenderBackendAction('getHyperliquidCandles', r.getHyperliquidCandles);
  useRenderBackendAction('getHyperliquidPositions', r.getHyperliquidPositions);
  useRenderBackendAction('previewHyperliquidOrder', r.previewHyperliquidOrder);
  useRenderBackendAction('listSupportedExchanges', r.listSupportedExchanges);
}

/** Shares the user's watchlist and preferred exchanges with the copilot as readable context. */
export function useCryptoWatchlistContext(watchlist: readonly string[], exchanges: readonly ExchangeId[] = []): string | undefined {
  return useCopilotReadable({
    description: 'The user crypto watchlist (base assets) and preferred exchanges for price comparisons',
    value: { watchlist, exchanges },
  });
}

/** Shares a Hyperliquid wallet or vault address the copilot may inspect read-only. */
export function useHyperliquidAddressContext(address: string | null): string | undefined {
  return useCopilotReadable({
    description: 'Hyperliquid wallet or vault address to use for read-only position lookups',
    value: address,
    available: address ? 'enabled' : 'disabled',
  });
}
