import { calculateMWR } from './calculations.js';

export function periodReturn(history, cashFlows, start, end, method, symbol, annualized = false, { missingTransactionFxDate } = {}) {
  if (missingTransactionFxDate && missingTransactionFxDate <= end && (!symbol || method !== 'TWR')) return null;
  const last = history.findLast(point => point.date <= end);
  const opening = history.findLast(point => point.date < start);
  if (!last || last.date < start) return null;
  const benchmarkPrice = point => (point?.benchmarkPrices ?? point?.resolvedPrices)?.[symbol];
  const periods = history.filter(point => point.date >= start && point.date <= end);
  if (symbol ? ((opening && !(benchmarkPrice(opening) > 0)) || periods.some(point => !(benchmarkPrice(point) > 0)))
    : opening?.hasUnpricedHoldings || periods.some(point => point.dailyReturn === null)) return null;

  const startDate = opening?.date || periods[0].date;
  const days = (Date.parse(last.date) - Date.parse(startDate)) / 86400000;
  if (days <= 0) return null;
  let result;
  if (method === 'TWR') {
    result = symbol
      ? benchmarkPrice(last) / (benchmarkPrice(opening) || benchmarkPrice(periods[0])) - 1
      : periods.reduce((factor, point) => factor * (1 + point.dailyReturn), 1) - 1;
  } else {
    const valueAt = point => symbol ? point?.benchmarks?.[symbol] : point?.totalValue;
    const endingValue = valueAt(last);
    const initialValue = valueAt(opening) || 0;
    const flows = cashFlows.filter(flow => flow.date >= start && flow.date <= end);
    if (symbol && (!(endingValue > 0) || last.benchmarkFundingIncomplete?.[symbol])) return null;
    if (initialValue > 0) flows.unshift({ date: startDate, amount: -initialValue });
    if (!flows.length) return null;
    if (method === 'MWR') {
      const resultValue = calculateMWR(flows, endingValue, last.date, { annualized });
      return Number.isFinite(resultValue) ? resultValue : null;
    }
    const invested = flows.reduce((sum, flow) => sum + Math.max(-flow.amount, 0), 0);
    if (!invested) return null;
    result = (endingValue + flows.reduce((sum, flow) => sum + flow.amount, 0)) / invested;
  }
  const value = annualized ? Math.pow(1 + result, 365.25 / days) - 1 : result;
  return Number.isFinite(value) ? value : null;
}
