import { valuationSnapshots } from './stockValuationData.js';
import { stockAnalystTargets } from './stockAnalystTargets.js';

const fairBand = 0.15;
const analystWeight = 0.75;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

export function stockValuation(symbol) {
  if (!Object.hasOwn(valuationSnapshots, symbol)) return null;
  const { price, priceType, priceDate, metrics } = valuationSnapshots[symbol];
  const models = Object.entries(metrics).map(([name, [current, ...history]]) => {
    const historicalMedian = median(history);
    return { name, current, historicalMedian, years: history.length, estimate: price * historicalMedian / current };
  });
  const estimates = models.map(model => model.estimate);
  const historicalValue = median(estimates);
  const analystTargets = stockAnalystTargets(symbol);
  const analystValue = analystTargets.length ? median(analystTargets.map(target => target.estimate)) : null;
  const center = analystValue === null ? historicalValue
    : historicalValue * (1 - analystWeight) + analystValue * analystWeight;
  const low = center * (1 - fairBand);
  const high = center * (1 + fairBand);
  const status = price < low ? 'Undervalued' : price > high ? 'Overvalued' : 'Fairly Valued';
  const isThai = symbol.endsWith('.BK');
  const path = isThai ? `quote/bkk/${symbol.slice(0, -3)}/` : `stocks/${symbol.toLowerCase()}/`;
  return { price, priceType, priceDate, center, low, high, status, models, historicalValue, analystValue, analystTargets, analystWeight,
    fairBand, currency: isThai ? 'THB' : 'USD',
    source: `https://stockanalysis.com/${path}financials/ratios/` };
}
