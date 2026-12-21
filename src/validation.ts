import { ALL_EXCHANGES, type ExchangeId } from './types.js';

const SYMBOL_RE = /^[A-Z0-9]{1,20}$/;

/** Normalises and validates a base ticker symbol (for example BTC, ETH, SOL, HYPE). */
export function validateSymbol(raw: string, field = 'symbol'): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, '');
  if (!cleaned || !SYMBOL_RE.test(cleaned)) {
    throw new Error(`Invalid ${field}: "${raw}". Expected an alphanumeric base ticker such as BTC, ETH, or SOL.`);
  }
  return cleaned;
}

/** Validates an integer range, throwing a clear error if out of bounds. */
export function validateRange(value: number, min: number, max: number, field: string): number {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${field}: ${value}. Expected an integer between ${min} and ${max}.`);
  }
  return value;
}

/** Validates a finite positive number. */
export function validatePositiveNumber(value: number, field: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${field}: ${value}. Expected a positive number.`);
  }
  return value;
}

/** Deduplicates and validates an exchange list while preserving order. */
export function dedupeExchanges(exchanges: readonly ExchangeId[]): ExchangeId[] {
  if (exchanges.length === 0) {
    throw new Error('At least one exchange must be provided.');
  }
  const seen = new Set<ExchangeId>();
  const result: ExchangeId[] = [];
  for (const ex of exchanges) {
    if (!(ALL_EXCHANGES as readonly string[]).includes(ex)) {
      throw new Error(`Unsupported exchange: "${String(ex)}". Supported: ${ALL_EXCHANGES.join(', ')}.`);
    }
    if (!seen.has(ex)) {
      seen.add(ex);
      result.push(ex);
    }
  }
  return result;
}

/** Normalises and deduplicates an optional list of Hyperliquid coin symbols. */
export function normalizeCoins(coins?: readonly string[]): string[] | undefined {
  if (!coins || coins.length === 0) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of coins) {
    const coin = validateSymbol(raw, 'coin');
    if (!seen.has(coin)) {
      seen.add(coin);
      out.push(coin);
    }
  }
  return out;
}
