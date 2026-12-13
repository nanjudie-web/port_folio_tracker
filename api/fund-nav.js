import { wealthxFundIds } from '../src/utils/wealthxNav.js';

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
  if (!Object.hasOwn(wealthxFundIds, symbol)) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Unsupported fund' }));
    return;
  }

  try {
    const fundId = wealthxFundIds[symbol];
    const response = await fetch(`https://www.wealthx.co/api/funds/${fundId}/navs/MAX`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`WealthX returned HTTP ${response.status}`);
    const { fund } = await response.json();
    if (fund?.id !== fundId || !Array.isArray(fund.navs)) throw new Error('Invalid fund response');

    const prices = {};
    for (const { at, nav } of fund.navs) {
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
    }));
  } catch {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'WealthX NAV is unavailable' }));
  }
}
