import { stockValuation } from './stockValuation.js';
import { valuationSnapshotDate } from './stockValuationData.js';

const day = 86_400_000;
const cacheKey = `portfolio-sec-filings:${valuationSnapshotDate}:`;
const requests = new Map();
const retryAfter = new Map();
const valuesByMultiple = { 'P/E': 'earnings', 'P/S': 'sales', 'P/FCF': 'freeCashFlow', 'P/B': 'equity' };

// AMZN 2025 10-K and September 2026 10-Q. Amounts in USD.
// TTM = full year 2025 plus nine months 2026 minus nine months 2025.
const filingSnapshots = {
  AMZN: {
    symbol: 'AMZN',
    periodEnd: '2026-09-30',
    shares: 10_813_138_306,
    shareBasis: 'outstanding',
    values: {
      earnings: (77_670 + 113_587 - 56_478) * 1e6,
      sales: (716_924 + 584_069 - 503_538) * 1e6,
    },
    source: 'https://www.sec.gov/Archives/edgar/data/1018724/000101872426000040/amzn-20260930.htm',
  },
};

function readSaved(symbol) {
  try {
    return JSON.parse(localStorage.getItem(cacheKey + symbol)) ?? null;
  } catch {
    return null;
  }
}

export function readFiling(symbol) {
  return readSaved(symbol) ?? filingSnapshots[symbol] ?? null;
}

export function loadFiling(symbol) {
  const saved = readSaved(symbol);
  const fallback = saved ?? filingSnapshots[symbol] ?? null;
  if (!stockValuation(symbol) || symbol === 'TSM' || symbol.endsWith('.BK')) return Promise.resolve(null);
  if (requests.has(symbol)) return requests.get(symbol);
  if (Date.now() - Date.parse(saved?.retrievedAt) < day || retryAfter.get(symbol) > Date.now()) return Promise.resolve(fallback);

  retryAfter.set(symbol, Date.now() + 900_000);
  const request = (async () => {
    try {
      const response = await fetch(`/api/stock-filings?symbol=${encodeURIComponent(symbol)}`, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return fallback;
      const filing = await response.json();
      if (filing.symbol !== symbol || !filing.values || !(filing.shares > 0) ||
        !Number.isFinite(Date.parse(filing.retrievedAt)) || !Number.isFinite(Date.parse(filing.periodEnd)) ||
        (fallback && fallback.periodEnd > filing.periodEnd)) return fallback;
      try {
        localStorage.setItem(cacheKey + symbol, JSON.stringify(filing));
      } catch {
        // The current page can use the result even if browser storage is disabled.
      }
      return filing;
    } catch {
      return fallback;
    } finally {
      requests.delete(symbol);
    }
  })();
  requests.set(symbol, request);
  return request;
}

export function filingValuation(symbol, filing, quote) {
  const historical = stockValuation(symbol);
  if (!historical) return null;
  const { models, currency, fairBand, source: multiplesSource } = historical;
  const hasQuote = quote?.currency === currency && Number.isFinite(quote.latestPrice) && quote.latestPrice > 0;
  const price = hasQuote ? quote.latestPrice : historical.price;
  const statementModels = filing?.symbol === symbol && Number.isFinite(filing.shares) && filing.shares > 0
    ? models.flatMap(model => {
      const amount = filing.values?.[valuesByMultiple[model.name]];
      const perShare = amount / filing.shares;
      return Number.isFinite(perShare) && perShare > 0
        ? [{ ...model, perShare, estimate: perShare * model.historicalMedian }] : [];
    })
    : [];
  const estimates = (statementModels.length ? statementModels : models).map(model => model.estimate).sort((a, b) => a - b);
  const center = (estimates[Math.floor((estimates.length - 1) / 2)] + estimates[Math.floor(estimates.length / 2)]) / 2;
  const low = center * (1 - fairBand);
  const high = center * (1 + fairBand);
  const status = price < low ? 'Undervalued' : price > high ? 'Overvalued' : 'Fair';
  return {
    price, priceDate: hasQuote ? quote.latestQuoteDate : historical.priceDate, hasQuote, center, low, high, status, fairBand,
    currency, multiplesSource, statement: statementModels.length ? filing : null,
    models: statementModels.length ? statementModels : models,
  };
}
