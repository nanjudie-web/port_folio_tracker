const MONEX_GOLD_URL = 'https://www.monex.com/gold-prices/';

export function readMonexSpot(html) {
  const cell = /<td\b[^>]*\bid\s*=\s*["']spotoz["'][^>]*>([\s\S]*?)<\/td\s*>/i.exec(html);
  const text = cell?.[1].replace(/<[^>]*>|&nbsp;|&#160;/gi, '').trim();
  const price = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.test(text ?? '')
    ? Number(text.replace(/[$,\s]/g, '')) : NaN;
  if (!(price > 0) || !Number.isFinite(price)) throw new Error('Monex gold spot price is unavailable');
  return price;
}

export default async function goldSpot(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }
  try {
    const response = await fetch(MONEX_GOLD_URL, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Monex returned HTTP ${response.status}`);
    const price = readMonexSpot(await response.text());
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
    res.end(JSON.stringify({ price, currency: 'USD' }));
  } catch {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'Monex gold spot price is unavailable' }));
  }
}
