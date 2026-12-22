import { execFileSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import {
  analyseCrossExchangeSpreadAction,
  analyseHyperliquidFundingExtremesAction,
  compareCryptoPricesAction,
  cryptoActions,
  getHyperliquidCandlesAction,
  getHyperliquidFundingAction,
  getHyperliquidOrderbookAction,
  getHyperliquidPositionsAction,
  listSupportedExchangesAction,
  previewHyperliquidOrderAction,
} from './actions.js';
import { computeOrderBookImbalance, summariseCandles } from './analytics.js';
import { clearClientCache, getHyperliquidClient, getPublicClient, publicClientCacheSize } from './clients.js';
import { streamHyperliquidAllMids } from './market.js';
import { COPILOTKIT_ENDPOINT, createCryptoCopilotServer } from './server.js';
import {
  dedupeExchanges,
  normalizeCoins,
  validatePositiveNumber,
  validateRange,
  validateSymbol,
} from './validation.js';
import { OpenAIAdapter } from '@copilotkit/runtime';
import OpenAI from 'openai';
import {
  ALL_EXCHANGES,
  type CompareTickersResult,
  type ExchangeDescriptor,
  type HyperliquidCandle,
  type HyperliquidClearinghouseState,
  type HyperliquidFundingRow,
  type HyperliquidL2Book,
  type HyperliquidOrderPreview,
} from './types.js';

const HLP_VAULT = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';
let failures = 0;

function check(label: string, ok: boolean, detail = ''): void {
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (detail ? '  ' + detail : ''));
  if (!ok) failures++;
}

async function step(label: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    check(label, false, err instanceof Error ? err.message : String(err));
  }
}

function throws(fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

async function main(): Promise<void> {
  console.log('crypto-copilotkit-agent smoke test (live mainnet, no keys)\n');

  await step('0a. lazy client cache reuse and clear', async () => {
    clearClientCache();
    const hl1 = getHyperliquidClient(false);
    const hl2 = getHyperliquidClient(false);
    const hlTest = getHyperliquidClient(true);
    const bn1 = getPublicClient('binance');
    const bn2 = getPublicClient('binance');
    const reused = hl1 === hl2 && hl1 !== hlTest && bn1 === bn2 && publicClientCacheSize() === 3;
    clearClientCache();
    check('0a. client cache reuse and clear', reused && publicClientCacheSize() === 0, 'size after clear=' + publicClientCacheSize());
  });

  await step('0b. input validation and exchange deduplication', async () => {
    const symOk = validateSymbol('btc-usdt') === 'BTC' && validateSymbol('eth_perp') === 'ETH';
    const deduped = dedupeExchanges(['hyperliquid', 'binance', 'hyperliquid', 'okx']);
    const coins = normalizeCoins(['btc', 'ETH-PERP', 'btc']);
    const rejects =
      throws(() => validateSymbol('')) &&
      throws(() => validateSymbol('BTC/USD!')) &&
      throws(() => validateRange(0, 1, 100, 'depth')) &&
      throws(() => validatePositiveNumber(-5, 'notionalUsd')) &&
      throws(() => dedupeExchanges([]));
    check(
      '0b. validation, dedupe and 5 rejection checks',
      symOk && deduped.length === 3 && coins?.length === 2 && rejects,
      'deduped=' + deduped.join(',') + ' coins=' + coins?.join(','),
    );
  });

  await step('0c. CLI --help, --version and unknown flag exit 2', async () => {
    const helpOut = execFileSync(process.execPath, ['dist/server.js', '--help'], { encoding: 'utf8' });
    const verOut = execFileSync(process.execPath, ['dist/server.js', '--version'], { encoding: 'utf8' }).trim();
    let badExitCode = 0;
    try {
      execFileSync(process.execPath, ['dist/server.js', '--bogus-flag'], { stdio: 'pipe' });
    } catch (err: unknown) {
      badExitCode = (err as { status?: number }).status ?? -1;
    }
    check(
      '0c. CLI flags',
      helpOut.includes('crypto-copilotkit-agent') && /^\d+\.\d+\.\d+/.test(verOut) && badExitCode === 2,
      'version=' + verOut + ' badExit=' + badExitCode,
    );
  });

  await step('1. CopilotRuntime HTTP endpoint', async () => {
    // The runtime info route needs a real service adapter to register its default agent.
    // A placeholder key is fine here because the info call never reaches OpenAI.
    const serviceAdapter = new OpenAIAdapter({ openai: new OpenAI({ apiKey: 'smoke-test-placeholder' }) });
    const server = createCryptoCopilotServer({ serviceAdapter });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const base = 'http://127.0.0.1:' + port;
    try {
      const health = await fetch(base + '/health');
      const body: { ok: boolean; actions: string[] } = await health.json();
      check('1a. /health', health.status === 200 && body.ok && body.actions.length === 9, 'actions=' + body.actions.join(','));
      const info = await fetch(base + COPILOTKIT_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method: 'info' }),
      });
      const runtimeInfo: { version?: string; agents?: Record<string, { className?: string }> } = await info.json();
      const agent = runtimeInfo.agents?.default;
      check('1b. POST ' + COPILOTKIT_ENDPOINT + ' info', info.status === 200 && agent !== undefined, 'runtime=' + runtimeInfo.version + ' agent=' + agent?.className);
      const exchanges = await fetch(base + '/api/exchanges');
      const list: ExchangeDescriptor[] = await exchanges.json();
      check('1c. /api/exchanges', list.length === 10, list.length + ' exchanges');
      const preflight = await fetch(base + COPILOTKIT_ENDPOINT, { method: 'OPTIONS' });
      const missing = await fetch(base + '/does-not-exist');
      check(
        '1d. CORS OPTIONS preflight and 404',
        preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === '*' && missing.status === 404,
        'options=' + preflight.status + ' missing=' + missing.status,
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  check('2. nine actions registered', cryptoActions.length === 9, cryptoActions.map((a) => a.name).join(', '));

  await step('3. compareCryptoPrices', async () => {
    let res: CompareTickersResult = await compareCryptoPricesAction.handler?.({ symbol: 'BTC', exchanges: undefined });
    if (res.errors.length > 0) {
      console.log('      retrying once after: ' + res.errors.map((e) => e.exchange + ' ' + e.message).join('; '));
      res = await compareCryptoPricesAction.handler?.({ symbol: 'BTC', exchanges: undefined });
    }
    for (const t of res.tickers) {
      console.log('      ' + t.exchange.padEnd(12) + ' ' + t.market.padEnd(10) + ' mid=' + t.midPrice.toFixed(2) + ' spread=' + t.spreadBps + 'bps ' + t.latencyMs + 'ms');
    }
    for (const e of res.errors) console.log('      ' + e.exchange.padEnd(12) + ' ERROR ' + e.message);
    check('3. BTC prices across exchanges', res.tickers.length === ALL_EXCHANGES.length, res.tickers.length + '/' + ALL_EXCHANGES.length + ' ok');
  });

  await step('4. getHyperliquidFunding', async () => {
    const rows: HyperliquidFundingRow[] = await getHyperliquidFundingAction.handler?.({ coins: 'BTC,ETH,SOL,HYPE', limit: 4 });
    for (const r of rows) console.log('      ' + r.coin.padEnd(6) + ' mark=' + r.markPrice + ' oracle=' + r.oraclePrice + ' funding1h=' + r.fundingRate1h + ' (' + r.fundingRateAnnualisedPct + '% apr) oi=' + r.openInterest);
    check('4. Hyperliquid funding, mark and OI', rows.length === 4 && rows.every((r) => r.markPrice > 0 && r.openInterest > 0), rows.length + ' coins');
  });

  await step('5. getHyperliquidOrderbook + imbalance', async () => {
    const book: HyperliquidL2Book = await getHyperliquidOrderbookAction.handler?.({ coin: 'ETH', depth: 5 });
    const imb = computeOrderBookImbalance(book, 5);
    check('5. Hyperliquid ETH L2 book + analytics', book.bids.length > 0 && book.asks.length > 0 && imb.levelsEvaluated === 5, 'bid=' + book.bestBid + ' ask=' + book.bestAsk + ' spread=' + book.spreadBps + 'bps bias=' + imb.bias);
  });

  await step('6. getHyperliquidCandles + summary', async () => {
    const candles: HyperliquidCandle[] = await getHyperliquidCandlesAction.handler?.({ coin: 'BTC', interval: '1h', limit: 24 });
    const last = candles[candles.length - 1];
    const summary = summariseCandles(candles);
    check('6. Hyperliquid BTC 1h candles + analytics', candles.length >= 20 && last !== undefined && last.close > 0 && summary.vwap !== null, candles.length + ' candles, last close=' + last?.close + ' vwap=' + summary.vwap);
  });

  await step('7. getHyperliquidPositions', async () => {
    const s: HyperliquidClearinghouseState = await getHyperliquidPositionsAction.handler?.({ address: HLP_VAULT });
    check('7. HLP vault clearinghouse state', s.accountValue > 0, 'accountValue=' + s.accountValue.toFixed(2) + ' positions=' + s.positions.length + ' marginUsed=' + s.totalMarginUsed.toFixed(2));
  });

  await step('8. previewHyperliquidOrder', async () => {
    const p: HyperliquidOrderPreview = await previewHyperliquidOrderAction.handler?.({ coin: 'BTC', side: 'buy', notionalUsd: 100, limitPrice: undefined, leverage: 3 });
    check('8. dry-run order preview', p.dryRun && p.size > 0 && p.request.symbol === 'BTC', 'size=' + p.size + ' px=' + p.limitPrice + ' notional=' + p.notionalUsd + ' margin=' + p.initialMarginUsd + ' warnings=' + p.warnings.length);
  });

  await step('8b. analyseCrossExchangeSpread + analyseHyperliquidFundingExtremes', async () => {
    const spread = await analyseCrossExchangeSpreadAction.handler?.({ symbol: 'BTC', exchanges: 'hyperliquid,binance,okx' });
    const extremes = await analyseHyperliquidFundingExtremesAction.handler?.({ limit: 20, topN: 3 });
    check(
      '8b. live analytics actions',
      spread.exchangeCount === 3 && spread.meanMidPrice !== null && extremes.evaluatedCount === 20,
      'dispersion=' + spread.dispersionBps + 'bps fundingMeanApr=' + extremes.meanAnnualisedPct + '%',
    );
  });

  await step('9. listSupportedExchanges', async () => {
    const list: readonly ExchangeDescriptor[] = await listSupportedExchangesAction.handler?.();
    check('9. supported exchanges', list.length === 10, list.map((e) => e.sdk).join(', '));
  });

  await step('10. Hyperliquid allMids WebSocket', async () => {
    let stream: Awaited<ReturnType<typeof streamHyperliquidAllMids>> | undefined;
    const mids = await new Promise<Record<string, string>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no allMids update within 20s')), 20_000);
      streamHyperliquidAllMids({
        onMids: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
        onError: reject,
      }).then((s) => (stream = s), reject);
    });
    stream?.close();
    check('10. live allMids tick received and socket closed', Number(mids.BTC) > 0, 'BTC=' + mids.BTC + ' ETH=' + mids.ETH + ' coins=' + Object.keys(mids).length);
  });

  console.log('\n' + (failures === 0 ? 'All checks passed' : failures + ' check(s) failed'));
  process.exit(failures === 0 ? 0 : 1);
}

void main();
