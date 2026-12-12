import { DOT_ID, sheetDate } from './dotRecord.js';

const ASSET_SHEET_GID = '77173675';
const GOLD_FX_ESTIMATE = 33;
export const ASSET_SHEET_URL = `https://docs.google.com/spreadsheets/d/${DOT_ID}/edit?gid=${ASSET_SHEET_GID}#gid=${ASSET_SHEET_GID}`;
export const assetPortfolios = {
  gold: { label: 'ทอง', symbol: 'GOLD-SPOT', currency: 'USD', unit: 'ทรอยออนซ์' },
  btc: { label: 'BTC', symbol: 'BTC-USD', currency: 'THB', unit: 'BTC' },
};
export const assetQuoteSymbols = new Set(Object.values(assetPortfolios).map(asset => asset.symbol));

function readNumber(value) {
  if (typeof value === 'number') return value;
  const text = String(value ?? '').trim();
  return text ? Number(text.replaceAll(',', '')) : NaN;
}

export function parseAssetPortfolios(rows) {
  const portfolios = {
    gold: { trades: [], skipped: 0 },
    btc: { trades: [], skipped: 0 },
  };

  for (const [index, row] of rows.entries()) {
    const [date, ticker, action, quantity, price, costThb] = row;
    const asset = { gold: 'gold', btc: 'btc', 'ทอง': 'gold' }[String(ticker ?? '').trim().toLowerCase()];
    if (!asset || !Object.hasOwn(portfolios, asset)) continue;

    const side = String(action ?? '').trim().toLowerCase();
    const usesGoldBuyCost = asset === 'gold' && side !== 'sell';
    const rawUnits = readNumber(quantity);
    const units = side === 'sell' ? Math.abs(rawUnits) : rawUnits;
    const unitPrice = readNumber(price);
    const amount = units * unitPrice;
    const tradeDate = sheetDate(date) ?? String(date ?? '');
    const portfolio = portfolios[asset];
    const hasUnitPrice = unitPrice > 0 && Number.isFinite(amount);
    if (!['buy', 'sell', ''].includes(side) || !Number.isFinite(units) || !(units > 0) ||
        (!usesGoldBuyCost && !hasUnitPrice) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(tradeDate) || !Number.isFinite(Date.parse(tradeDate))) {
      portfolio.skipped += 1;
      continue;
    }

    portfolio.trades.push({
      id: `btc-gold-${index + 2}`,
      date: tradeDate,
      side: side || 'buy',
      units,
      unitPrice: hasUnitPrice ? unitPrice : null,
      amount: hasUnitPrice ? amount : null,
      costThb: usesGoldBuyCost ? readNumber(costThb) : null,
    });
  }

  return portfolios;
}

export function toAssetTransaction(asset, trade, fxByDate) {
  const { label, symbol, currency } = assetPortfolios[asset];
  const isSale = trade.side === 'sell';
  const goldBuy = asset === 'gold' && !isSale;
  const amount = goldBuy
    ? trade.costThb
    : trade.amount * (currency === 'USD' ? fxByDate(trade.date) : 1);
  if (!(amount > 0) || !Number.isFinite(amount)) return null;
  // Record can compute Shares as THB cost divided by a USD/oz price when USD cost is missing.
  const mixedGoldUnits = goldBuy && trade.amount !== null &&
    Math.abs(trade.amount - amount) <= 0.05;
  const units = mixedGoldUnits ? trade.units / (fxByDate(trade.date) || GOLD_FX_ESTIMATE) : trade.units;
  return {
    id: trade.id,
    date: trade.date,
    type: isSale ? 'SELL' : 'BUY',
    symbol,
    shares: units,
    amount,
    amountUsd: currency === 'USD' && trade.unitPrice !== null ? units * trade.unitPrice : null,
    assetClass: label,
  };
}

export function goldSpotComparison(trades, spotPrice) {
  let cost = 0;
  let weightedPrices = 0;
  for (const trade of trades) {
    if (trade.side !== 'buy' || !(trade.costThb > 0) || !(trade.unitPrice > 0)) continue;
    cost += trade.costThb;
    weightedPrices += trade.unitPrice * trade.costThb;
  }
  const averagePrice = cost > 0 ? weightedPrices / cost : null;
  return {
    averagePrice,
    spotPrice,
    priceReturn: averagePrice && spotPrice > 0 ? spotPrice / averagePrice - 1 : null,
  };
}

export function summarizeAssetTrades(trades) {
  let bought = 0;
  let sold = 0;
  let totalBuys = 0;
  let missingBuyCost = false;
  for (const trade of trades) {
    if (trade.side === 'sell') {
      sold += trade.units;
    } else {
      bought += trade.units;
      if (Number.isFinite(trade.amount)) totalBuys += trade.amount;
      else missingBuyCost = true;
    }
  }
  return {
    units: bought - sold,
    totalBuys: missingBuyCost ? null : totalBuys,
    averageBuyPrice: bought && !missingBuyCost ? totalBuys / bought : null,
  };
}

export async function fetchAssetPortfolios(signal) {
  const params = new URLSearchParams({
    gid: ASSET_SHEET_GID,
    range: 'A:F',
    headers: '1',
    tqx: 'out:json',
    cacheBust: String(Date.now()),
  });
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${DOT_ID}/gviz/tq?${params}`, {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) throw new Error(`อ่าน BTC_GOLD ไม่สำเร็จ (HTTP ${response.status})`);
  const payload = (await response.text()).trim().match(/^(?:\/\*O_o\*\/\s*)?google\.visualization\.Query\.setResponse\(([\s\S]+)\);$/);
  if (!payload) throw new Error('Google ไม่ส่งข้อมูลจาก BTC_GOLD กลับมา กรุณาตรวจสอบสิทธิ์เข้าถึงชีต');

  const { status, table } = JSON.parse(payload[1]);
  if (status !== 'ok' || !Array.isArray(table?.rows) || table.cols?.length !== 6) {
    throw new Error('ข้อมูล BTC_GOLD อยู่ในรูปแบบที่อ่านไม่ได้');
  }
  return parseAssetPortfolios(table.rows.map(row =>
    table.cols.map((_, index) => row.c?.[index]?.v ?? row.c?.[index]?.f ?? null)
  ));
}
