const cacheKey = symbol => `portfolio_market_quote_v1:${symbol}`;
const maxCacheAge = 7 * 24 * 60 * 60 * 1000;

export function readCachedQuote(symbol) {
  try {
    const entry = JSON.parse(localStorage.getItem(cacheKey(symbol)));
    if (entry?.quote && Date.now() - entry.savedAt <= maxCacheAge) {
      return { ...entry.quote, fromCache: true };
    }
    localStorage.removeItem(cacheKey(symbol));
  } catch {
    // Storage is optional when the browser blocks it.
  }
  return null;
}

export function cacheQuote(symbol, quote) {
  const prices = quote.prices ?? {};
  const latestQuoteDate = quote.latestNavDate ?? Object.keys(prices).sort().at(-1);
  if (!latestQuoteDate || !(prices[latestQuoteDate] > 0) || !['USD', 'THB'].includes(quote.currency)) return;
  try {
    localStorage.setItem(cacheKey(symbol), JSON.stringify({ savedAt: Date.now(), quote: { ...quote, latestQuoteDate } }));
  } catch {
    // A full or unavailable cache should not prevent displaying live prices.
  }
}
