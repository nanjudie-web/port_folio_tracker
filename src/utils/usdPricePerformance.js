import { calculateDailyPortfolio } from './calculations.js';

export function tlworldSubscriptionAtCost(transactions, navs) {
  const date = '2026-02-18';
  // Confirm the published inception NAV before valuing this documented IPO day.
  if (navs?.[date] > 0 || !(navs?.['2026-02-19'] > 0)) return null;
  const purchases = transactions.filter(trade => trade.symbol === 'TLWORLD-X' && trade.date === date &&
    trade.type === 'BUY' && trade.shares > 0 && trade.amount > 0 && trade.currency === 'THB');
  if (!purchases.length) return null;
  const cost = purchases.reduce((total, trade) => total + trade.amount, 0);
  const units = purchases.reduce((total, trade) => total + trade.shares, 0);
  return { date, costPerUnit: cost / units };
}

export function calculateUsdPricePerformance(transactions, quotes, benchmarks, thbPrices, fxByDate) {
  const priceTransactions = transactions.filter(trade => trade.type !== 'DIVIDEND');
  const converted = priceTransactions.map(trade => {
    const fx = fxByDate(trade.date, 7);
    return { ...trade, amount: fx > 0 ? trade.amount / fx : trade.amount, fxUnavailable: !(fx > 0) };
  });
  const symbols = new Set(priceTransactions.map(trade => trade.symbol));
  const prices = {};
  const benchmarkPrices = {};
  const fxDates = Object.keys(quotes['THB=X']?.prices ?? {});
  for (const symbol of new Set([...symbols, ...benchmarks])) {
    const quote = quotes[symbol];
    const usd = quote?.currency === 'USD';
    const raw = usd ? quote.prices : Object.fromEntries(
      Object.entries(thbPrices).flatMap(([date, values]) => values[symbol] > 0 ? [[date, values[symbol]]] : []),
    );
    const dates = Object.keys(raw).sort();
    let index = -1;
    // Revalue THB assets on FX trading dates while keeping genuine USD closes unchanged.
    for (const date of (usd ? dates : [...new Set([...dates, ...fxDates])].sort())) {
      while (index + 1 < dates.length && dates[index + 1] <= date) index++;
      if (index < 0 || Date.parse(date) - Date.parse(dates[index]) > 7 * 86400000) continue;
      const rate = usd ? 1 : fxByDate(date, 7);
      const close = raw[dates[index]];
      if (!(close > 0 && rate > 0)) continue;
      if (symbols.has(symbol)) (prices[date] ??= {})[symbol] = close / rate;
      if (benchmarks.includes(symbol)) (benchmarkPrices[date] ??= {})[symbol] = close / rate;
    }
  }
  for (const date of Object.keys(benchmarkPrices)) prices[date] ??= {};
  return {
    ...calculateDailyPortfolio(converted, prices, benchmarks, benchmarkPrices, { maxPriceAgeDays: 7 }),
    missingFxDate: converted.filter(trade => trade.fxUnavailable || trade.fxSource === 'current').map(trade => trade.date).sort()[0],
  };
}
