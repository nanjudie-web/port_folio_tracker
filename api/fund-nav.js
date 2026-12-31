import { getFundNavSource } from '../src/utils/wealthxNav.js';
import { fetchFinnomenaNav } from '../scripts/update-finnomena-nav.js';
import savedFinnomenaNav from '../data/finnomena-nav.json' with { type: 'json' };
// KKPAM's official Excel export, fund 549, since inception (through 2026-12-29).
import kkpUs500Nav from '../data/kkp-us500-uh-e-nav.json' with { type: 'json' };

const navDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' });
const savedNavUrl = 'https://raw.githubusercontent.com/nanjudie-web/port_folio_tracker/main/data/finnomena-nav.json';

async function getFinnomenaNav(id) {
  try {
    return await fetchFinnomenaNav(id, 4000);
  } catch {
    try {
      const response = await fetch(savedNavUrl, { signal: AbortSignal.timeout(3000) });
      if (response.ok) {
        const navs = (await response.json())[id];
        if (Array.isArray(navs) && navs.length) return navs;
      }
    } catch {
      // The deployment includes the last known prices if neither service responds.
    }
    return savedFinnomenaNav[id];
  }
}

async function getWealthxNav(id) {
  const response = await fetch(`https://www.wealthx.co/api/funds/${id}/navs/MAX`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`WealthX returned HTTP ${response.status}`);
  const { fund } = await response.json();
  if (fund?.id !== id || !Array.isArray(fund.navs)) throw new Error('Invalid WealthX fund response');
  return fund.navs.map(({ at, nav }) => [at, nav]);
}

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
    const navs = name === 'KKPAM' ? Object.entries(kkpUs500Nav)
      : name === 'Finnomena' ? await getFinnomenaNav(id) : await getWealthxNav(id);

    const prices = {};
    const sources = {};
    for (const [at, nav, provider] of navs) {
      const timestamp = Date.parse(at);
      if (Number.isFinite(timestamp) && Number.isFinite(nav) && nav > 0) {
        const date = navDate.format(timestamp);
        prices[date] = nav;
        sources[date] = provider ?? name;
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
      navSource: sources[latestNavDate],
    }));
  } catch {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: `${source.name} NAV is unavailable` }));
  }
}
