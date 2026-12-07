export const NAV_KEY = 'portfolio_manual_nav_v1';

export function applyManualNav(prices, entries, fundSymbols) {
  for (const [symbol, entry] of Object.entries(entries)) {
    const { nav, date } = entry ?? {};
    if (!fundSymbols.has(symbol) || !Number.isFinite(nav) || nav <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const hasMarketQuote = Object.values(prices).some(quotes => quotes[symbol] > 0);
    if (!hasMarketQuote) (prices[date] ??= {})[symbol] = nav;
  }
}
