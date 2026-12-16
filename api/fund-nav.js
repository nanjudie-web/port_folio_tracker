import { getFundNavSource } from '../src/utils/wealthxNav.js';

const navDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' });

export default async function fundNav(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const symbol = new URL(req.url, 'http://localhost').searchParams.get('symbol');
  const source = getFundNavSource(symbol);
  if (!source) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Unsupported fund' }));
    return;
  }

  try {
    const { name, id } = source;
    const isFinnomena = name === 'Finnomena';
    const url = isFinnomena
      ? `https://www.finnomena.com/fn3/api/fund/v2/public/funds/${id}/nav/q?range=MAX`
      : `https://www.wealthx.co/api/funds/${id}/navs/MAX`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`${name} returned HTTP ${response.status}`);
    const payload = await response.json();
    const navs = isFinnomena
      ? (payload.status === true ? payload.data?.navs : null)
      : (payload.fund?.id === id ? payload.fund.navs : null);
    if (!Array.isArray(navs)) throw new Error('Invalid fund response');

    const prices = {};
    for (const row of navs) {
      const at = isFinnomena ? row.date : row.at;
      const nav = isFinnomena ? row.value : row.nav;
      const timestamp = Date.parse(at);
      if (Number.isFinite(timestamp) && Number.isFinite(nav) && nav > 0) {
        prices[navDate.format(timestamp)] = nav;
      }
    }
    const latestNavDate = Object.keys(prices).sort().at(-1);
    if (!latestNavDate) throw new Error('No valid NAV data');

    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900');
    res.end(JSON.stringify({
      name: symbol,
      currency: 'THB',
      prices,
      latestPrice: prices[latestNavDate],
      latestNavDate,
      navSource: name,
    }));
  } catch {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: `${source.name} NAV is unavailable` }));
  }
}
