// 12-month analyst consensus snapshots collected on 2026-12-15.
// US targets are USD per listed share (or ADR). SCB targets are THB per share.
const marketBeatTargets = {
  AMZN: 322.96, NVDA: 249.36, LLY: 1482.23, RKLB: 95.85, SOFI: 21.13,
  GOOGL: 407.73, IONQ: 59.50, CRWD: 244.19, PLTR: 216.50, CEG: 347.64,
  JPM: 368.86, FICO: 908.46, COST: 1118.34, AXON: 606.16, HIMS: 27.43,
  NFLX: 87.60, META: 830.86, UBER: 98.51, TSM: 559.38, MU: 1343.80,
};

const spGlobalTargets = {
  AMZN: 327.20, NVDA: 232.07, LLY: 1528, RKLB: 90.32, SOFI: 20.47,
  GOOGL: 392.34, IONQ: 53.46, CRWD: 256.24, PLTR: 223.06, CEG: 337.17,
  JPM: 372.92, FICO: 814.31, COST: 1117, AXON: 521.85, HIMS: 23.12,
  NFLX: 83.70, META: 842.92, UBER: 95.73, TSM: 590.09, MU: 1395,
};

const nyseSymbols = new Set(['LLY', 'IONQ', 'JPM', 'FICO', 'HIMS', 'UBER', 'TSM']);

export function stockAnalystTargets(symbol) {
  if (symbol === 'SCB.BK') {
    return [
      { name: 'MarketScreener', estimate: 159.51, statistic: 'mean',
        url: 'https://www.marketscreener.com/quote/stock/THE-SIAM-COMMERCIAL-BANK-136710766/consensus/' },
      { name: 'Financial Times', estimate: 163, statistic: 'median',
        url: 'https://markets.ft.markitdigital.com/data/equities/tearsheet/forecasts?s=SCB%3ASET' },
    ];
  }

  const exchange = nyseSymbols.has(symbol) ? 'NYSE' : 'NASDAQ';
  return [
    { name: 'MarketBeat', estimate: marketBeatTargets[symbol], statistic: 'mean',
      url: `https://www.marketbeat.com/stocks/${exchange}/${symbol}/forecast/` },
    { name: 'S&P Global ผ่าน Stock Analysis', estimate: spGlobalTargets[symbol], statistic: 'mean',
      url: `https://stockanalysis.com/stocks/${symbol.toLowerCase()}/forecast/` },
  ].filter(({ estimate }) => Number.isFinite(estimate) && estimate > 0);
}
