import { useEffect, useState } from 'react';
import { dividendHoldings, estimateDividendPayments } from './dividendEstimates';

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' });
const cache = new Map();
const sixHours = 6 * 60 * 60 * 1000;

export function useDividendEstimates(universeTransactions, viewTransactions, liveThbRate) {
  const [history, setHistory] = useState({});
  const [revision, setRevision] = useState(0);
  const universe = JSON.stringify(dividendHoldings(universeTransactions)
    .map(({ key, symbol, market }) => ({ key, symbol, market })).sort((a, b) => a.key.localeCompare(b.key)));
  useEffect(() => {
    const controller = new AbortController();
    const queue = JSON.parse(universe);
    async function load() {
      while (queue.length && !controller.signal.aborted) {
        const group = queue.shift();
        const cached = cache.get(group.key);
        let data = null;
        if (revision === 0 && cached?.expires > Date.now()) {
          data = cached.data;
        } else {
          try {
            const params = new URLSearchParams({ symbol: group.symbol, market: group.market });
            const response = await fetch(`/api/dividend-history?${params}`, { signal: controller.signal });
            if (response.ok) data = await response.json();
            if (data) cache.set(group.key, { data, expires: Date.now() + sixHours });
          } catch { /* Failed lookups are shown separately. */ }
        }
        if (!controller.signal.aborted) {
          setHistory(previous => ({ ...previous, [group.key]: { data, revision } }));
        }
      }
    }
    queueMicrotask(() => {
      for (let index = 0; index < 4; index++) void load();
    });
    return () => controller.abort();
  }, [universe, revision]);

  const end = dateFormat.format(new Date());
  const start = `${end.slice(0, 4)}-01-01`;
  const groups = dividendHoldings(viewTransactions);
  const finished = groups.filter(group => history[group.key]?.revision === revision);
  const unavailable = finished.filter(group => !history[group.key].data || history[group.key].data.ignored > 0);
  const rows = finished.flatMap(group => {
    const data = history[group.key].data;
    if (!data) return [];
    const payments = estimateDividendPayments(group.trades, data.events, start, end);
    if (!payments.length) return [];
    return [{ ...group, ...data, payments, gross: payments.reduce((sum, payment) => sum + payment.gross, 0) }];
  }).sort((a, b) => a.currency.localeCompare(b.currency) || b.gross - a.gross);
  const usd = rows.filter(row => row.currency === 'USD').reduce((sum, row) => sum + row.gross, 0);
  const thb = rows.filter(row => row.currency === 'THB').reduce((sum, row) => sum + row.gross, 0);
  const hasRate = Number.isFinite(liveThbRate) && liveThbRate > 0;
  return {
    year: end.slice(0, 4), end, rows, usd, thb, rate: hasRate ? liveThbRate : null,
    totalThb: rows.length && (usd === 0 || hasRate) ? thb + usd * (hasRate ? liveThbRate : 0) : null,
    count: groups.length, checked: finished.length, unavailable,
    loading: finished.length < groups.length, refresh: () => setRevision(value => value + 1),
  };
}
