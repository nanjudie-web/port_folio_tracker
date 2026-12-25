const routes = {
  stocks: { path: 'stocks', currency: 'USD' },
  etf: { path: 'etf', currency: 'USD' },
  thai: { path: 'quote/bkk', currency: 'THB' },
};
const text = value => value.replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;|&#xA0;/gi, ' ').trim();

function isoDate(value) {
  if (!/^[A-Za-z]{3,9} \d{1,2}, \d{4}$/.test(value) && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value} UTC`);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
}

export function parseDividendHistory(html, currency) {
  for (const [, table] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => text(cell)));
    const headerIndex = rows.findIndex(row => row.some(cell => /ex[-\s]*(?:div|dividend)[-\s]*date/i.test(cell)) &&
      row.some(cell => /^(?:pay|payment|payable)\s+date$/i.test(cell)) && row.some(cell => /^(?:cash\s+)?amount$/i.test(cell)));
    if (headerIndex < 0) continue;
    const header = rows[headerIndex];
    const ex = header.findIndex(cell => /ex[-\s]*(?:div|dividend)[-\s]*date/i.test(cell));
    const paid = header.findIndex(cell => /^(?:pay|payment|payable)\s+date$/i.test(cell));
    const value = header.findIndex(cell => /^(?:cash\s+)?amount$/i.test(cell));
    let ignored = 0;
    const events = rows.slice(headerIndex + 1).flatMap(row => {
      if (row.length <= Math.max(ex, paid, value)) return [];
      const exDate = isoDate(row[ex]);
      const payDate = isoDate(row[paid]);
      const amountPattern = currency === 'THB' ? /^(?:฿\s*)?([\d,.]+)(?:\s*THB)?$/i : /^\$\s*([\d,.]+)$/;
      const amount = Number(row[value].match(amountPattern)?.[1].replace(/,/g, ''));
      if (!exDate || !payDate || payDate < exDate || !(amount > 0)) {
        ignored++;
        return [];
      }
      return [{ exDate, payDate, amount }];
    });
    return { events: [...new Map(events.map(event => [JSON.stringify(event), event])).values()], ignored };
  }
  if (/there is no dividend history available for/i.test(text(html))) return { events: [], ignored: 0 };
  throw new Error('Dividend history table unavailable');
}

export default async function handler(req, res) {
  const input = new URL(req.url ?? '/', 'http://localhost');
  const symbol = input.searchParams.get('symbol')?.toUpperCase();
  const market = input.searchParams.get('market');
  const route = Object.hasOwn(routes, market) ? routes[market] : null;
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (status === 200) res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400');
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'GET') return send(405, { error: 'Method not allowed' });
  if (!route || !/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(symbol ?? '')) return send(400, { error: 'Invalid symbol or market' });
  const sourceSymbol = route.currency === 'USD' ? symbol.toLowerCase().replace('.', '-') : symbol;
  const source = `https://stockanalysis.com/${route.path}/${encodeURIComponent(sourceSymbol)}/dividend/`;
  try {
    const upstream = await fetch(source, { signal: AbortSignal.timeout(9000) });
    if (!upstream.ok || upstream.redirected) return send(502, { error: 'Dividend history provider unavailable' });
    const { events, ignored } = parseDividendHistory(await upstream.text(), route.currency);
    return send(200, { currency: route.currency, source, events, ignored });
  } catch {
    return send(502, { error: 'Dividend history unavailable' });
  }
}
