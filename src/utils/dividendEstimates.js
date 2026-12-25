export function dividendHoldings(transactions) {
  const groups = new Map();
  for (const trade of transactions) {
    if (!['BUY', 'SELL'].includes(trade.type) || !trade.date || !(trade.shares > 0)) continue;
    let market;
    if (trade.symbol?.endsWith('.BK') && trade.assetClass === 'หุ้น') market = 'thai';
    if (trade.currency === 'USD' && trade.assetClass === 'หุ้น') market = 'stocks';
    if (trade.currency === 'USD' && trade.assetClass === 'ETF') market = 'etf';
    if (!market) continue;
    const symbol = market === 'thai' ? trade.symbol.slice(0, -3) : trade.symbol;
    const key = `${market}:${symbol}`;
    if (!groups.has(key)) groups.set(key, { key, symbol, market, trades: [] });
    groups.get(key).trades.push(trade);
  }
  return [...groups.values()];
}

export function estimateDividendPayments(trades, events, start, end) {
  const ordered = [...trades].sort((a, b) => a.date.localeCompare(b.date));
  const relevant = events.filter(event => event.payDate >= start && event.payDate <= end)
    .sort((a, b) => a.exDate.localeCompare(b.exDate));
  let index = 0;
  let shares = 0;
  return relevant.flatMap(event => {
    while (index < ordered.length && ordered[index].date < event.exDate) {
      const trade = ordered[index++];
      shares = Math.max(0, shares + (trade.type === 'BUY' ? trade.shares : -trade.shares));
    }
    return shares > 1e-10 ? [{ ...event, shares, gross: shares * event.amount }] : [];
  });
}
