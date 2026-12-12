import { fetchYahooFinanceData } from './yahooFinance.js';

const GOLD_API_URL = 'https://api.gold-api.com/price/XAU';

async function readSpotQuote(url, source, validateSymbol = false) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`โหลดค่า Gold Spot จาก ${source} ไม่สำเร็จ`);
  const { price, currency, symbol, updatedAt } = await response.json();
  if (!(price > 0) || !Number.isFinite(price) || currency !== 'USD' || (validateSymbol && symbol !== 'XAU')) {
    throw new Error(`ข้อมูล Gold Spot จาก ${source} ไม่ถูกต้อง`);
  }
  return { price, source, updatedAt: Number.isFinite(Date.parse(updatedAt)) ? updatedAt : null };
}

async function fetchSpotQuote() {
  try {
    return await readSpotQuote(GOLD_API_URL, 'Gold API', true);
  } catch {
    return readSpotQuote('/api/gold-spot', 'Monex');
  }
}

export async function fetchGoldMarketData() {
  const [spot, history] = await Promise.all([
    fetchSpotQuote(),
    fetchYahooFinanceData('GC=F').catch(() => null),
  ]);

  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' }).format(new Date());
  const historicalPrices = history?.currency === 'USD' ? history.prices : {};
  return {
    name: 'Gold Spot',
    currency: 'USD',
    latestPrice: spot.price,
    spotSource: spot.source,
    spotUpdatedAt: spot.updatedAt,
    prices: { ...historicalPrices, [date]: spot.price },
  };
}
