import { calculateHoldingsPerformance } from './calculations.js';

export const heldUsdScope = 'เฉพาะรายการ USD ที่ยังถือและมีข้อมูลครบ';

export function heldReturnLabels(category) {
  const asset = category === 'หุ้น' ? 'หุ้น' : ' ETF';
  return [
    `กำไร/ขาดทุนจากราคา${asset}อย่างเดียว · ไม่รวมค่าเงิน (USD)`,
    `กำไร/ขาดทุนจาก${asset}รวมค่าเงินแล้ว (THB)`,
  ];
}

export function calculateFxBreakdown(transactions, holdings, quotes, asOf) {
  const pricesUsd = {};
  for (const holding of holdings) {
    const quote = quotes[holding.symbol];
    if (quote?.currency !== 'USD' || !asOf) continue;
    const date = Object.keys(quote.prices).filter(date => date <= asOf && quote.prices[date] > 0).sort().at(-1);
    if (date) pricesUsd[holding.symbol] = quote.prices[date];
  }

  const unavailable = new Set(transactions.filter(tx => tx.type === 'BUY' && !(tx.amountUsd > 0)).map(tx => tx.symbol));
  const usdTrades = transactions
    .filter(tx => pricesUsd[tx.symbol] > 0 && !unavailable.has(tx.symbol))
    .map(tx => ({ ...tx, amount: tx.amountUsd ?? 0 }));
  const usdHoldings = new Map(calculateHoldingsPerformance(usdTrades, pricesUsd).map(holding => [holding.symbol, holding]));

  return holdings.flatMap(holding => {
    const usd = usdHoldings.get(holding.symbol);
    if (!usd || !(holding.currentPrice > 0) || !(usd.currentPrice > 0) || usd.sharesOwned !== holding.sharesOwned) return [];
    const effectiveRate = holding.currentPrice / usd.currentPrice;
    const priceGain = usd.unrealizedGain * effectiveRate;
    return [{
      symbol: holding.symbol,
      priceGainUsd: usd.unrealizedGain,
      costUsd: usd.costBasis,
      costThb: holding.costBasis,
      priceGain,
      fxGain: holding.unrealizedGain - priceGain,
      totalGain: holding.unrealizedGain,
    }];
  });
}

export function summarizeFxReturns(rows) {
  const totals = { priceGainUsd: 0, costUsd: 0, totalGain: 0, fxGain: 0, fxCost: 0, costThb: 0, count: 0 };
  for (const row of rows) {
    if (!(row.costUsd > 0 && row.costThb > 0) || !Number.isFinite(row.priceGainUsd) || !Number.isFinite(row.totalGain)) continue;
    totals.priceGainUsd += row.priceGainUsd;
    totals.costUsd += row.costUsd;
    totals.totalGain += row.totalGain;
    totals.costThb += row.costThb;
    if (Number.isFinite(row.fxGain)) {
      totals.fxGain += row.fxGain;
      totals.fxCost += row.costThb;
    }
    totals.count += 1;
  }
  return {
    priceReturn: totals.costUsd > 0 ? totals.priceGainUsd / totals.costUsd : null,
    returnWithFx: totals.costThb > 0 ? totals.totalGain / totals.costThb : null,
    fxGain: totals.fxCost > 0 ? totals.fxGain : null,
    fxReturn: totals.fxCost > 0 ? totals.fxGain / totals.fxCost : null,
    count: totals.count,
  };
}
