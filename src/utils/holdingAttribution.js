export function contributionStart(end, range) {
  if (range === 'YTD') return `${end.slice(0, 4)}-01-01`;
  const date = new Date(`${end}T00:00:00Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - (range === '1M' ? 1 : 3));
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

export function holdingAttribution(history, transactions, cashFlows, range) {
  const closing = history.at(-1);
  if (!closing) return { rows: [], missing: 0, start: null, end: null, base: null };
  const end = closing.date;
  const start = contributionStart(end, range);
  const opening = history.findLast(point => point.date < start);
  const deposits = cashFlows.filter(flow => flow.date >= start && flow.date <= end)
    .reduce((sum, flow) => sum + Math.max(0, -flow.amount), 0);
  const capital = (opening?.totalValue ?? 0) + deposits;
  const base = !opening?.hasUnpricedHoldings && capital > 0 ? capital : null;
  const positions = new Map();
  function position(symbol) {
    if (!positions.has(symbol)) positions.set(symbol, { symbol, opening: 0, closing: 0, buys: 0, sales: 0, dividends: 0, missing: false });
    return positions.get(symbol);
  }
  for (const [key, point] of [['opening', opening], ['closing', closing]]) {
    for (const row of point?.holdingsBreakdown ?? []) {
      if (!(row.shares > 0)) continue;
      const target = position(row.symbol);
      if (row.price > 0 && Number.isFinite(row.value)) target[key] = row.value;
      else target.missing = true;
    }
  }
  const tradeField = { BUY: 'buys', SELL: 'sales', DIVIDEND: 'dividends' };
  for (const trade of transactions) {
    const key = tradeField[trade.type];
    if (key && trade.symbol && trade.symbol !== '-' && trade.date >= start && trade.date <= end && Number.isFinite(trade.amount)) {
      position(trade.symbol)[key] += trade.amount;
    }
  }
  const rows = [];
  let missing = 0;
  for (const row of positions.values()) {
    if (row.missing) { missing++; continue; }
    const impact = row.closing - row.opening - row.buys + row.sales + row.dividends;
    if (Math.abs(impact) < 0.01) continue;
    rows.push({ ...row, impact, points: base === null ? null : impact / base * 100 });
  }
  rows.sort((a, b) => b.impact - a.impact || a.symbol.localeCompare(b.symbol));
  return { rows, missing, start, end, base };
}
