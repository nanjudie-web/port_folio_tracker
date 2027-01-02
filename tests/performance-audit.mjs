import assert from 'node:assert/strict';
import {calculateDailyPortfolio, calculateMWR} from '../src/utils/calculations.js';
import {cumulativeReturnSeries, periodReturn} from '../src/utils/periodReturns.js';
import fundNav from '../api/fund-nav.js';
import { toPortfolioTransaction } from '../src/utils/dotRecord.js';
import { calculateUsdPricePerformance, tlworldSubscriptionAtCost } from '../src/utils/usdPricePerformance.js';
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const test=(n,f)=>{try{f();console.log('PASS',n)}catch(e){console.log('FAIL',n,e.message);process.exitCode=1}};
test('one-year MWR, no flows',()=>eq(calculateMWR([{date:'2025-01-01',amount:-100}],110,'2026-01-01'),.1));
test('same-day only is not a measured return',()=>assert.equal(calculateMWR([{date:'2025-01-01',amount:-100}],110,'2025-01-01'),null));
test('mid-period deposit, known IRR',()=>{let start='2025-01-01',mid='2025-07-02',end='2026-01-01',r=.1;let fv=100*(1+r)+100*(1+r)**((Date.parse(end)-Date.parse(mid))/(Date.parse(end)-Date.parse(start)));eq(calculateMWR([{date:start,amount:-100},{date:mid,amount:-100}],fv,end),r)});
const tx=[{date:'2025-01-01',type:'BUY',symbol:'TEST',shares:1,amount:100},{date:'2025-02-01',type:'BUY',symbol:'TEST',shares:1,amount:121},{date:'2025-03-01',type:'DIVIDEND',symbol:'TEST',amount:5}];
const prices={'2025-01-01':{TEST:100,BENCH:100},'2025-01-31':{TEST:110,BENCH:110},'2025-02-01':{TEST:121,BENCH:121},'2025-02-28':{TEST:121,BENCH:121},'2025-03-31':{TEST:125,BENCH:125}};
const p=calculateDailyPortfolio(tx,prices,['BENCH']);const v=(s,e,m,b)=>periodReturn(p.history,p.cashFlows,s,e,m,b);
test('monthly TWR Jan',()=>eq(v('2025-01-01','2025-01-31','TWR'),.1));
test('quarterly TWR geometrically chains monthly TWR',()=>{const months=[['2025-01-01','2025-01-31'],['2025-02-01','2025-02-28'],['2025-03-01','2025-03-31']];eq(v('2025-01-01','2025-03-31','TWR'),months.reduce((f,[s,e])=>f*(1+v(s,e,'TWR')),1)-1)});
test('annualized vs periodic (same duration)',()=>eq(calculateMWR([{date:'2025-01-01',amount:-100}],121,'2027-01-01',{annualized:true}),(1.21)**(365.25/730)-1));
test('missing initial quote invalidates performance',()=>{const x=calculateDailyPortfolio(tx,{'2025-01-02':{TEST:100},'2025-03-31':{TEST:125}},[]);assert.equal(periodReturn(x.history,x.cashFlows,'2025-01-01','2025-03-31','MWR'),null)});
test('benchmark cannot be calculated from skipped initial funding',()=>{const x=calculateDailyPortfolio(tx,{'2025-01-01':{TEST:100},'2025-01-02':{TEST:100,BENCH:100},'2025-02-01':{TEST:121,BENCH:121},'2025-03-31':{TEST:125,BENCH:125}},['BENCH']);assert.equal(periodReturn(x.history,x.cashFlows,'2025-02-01','2025-03-31','MWR','BENCH'),null)});
test('adjusted benchmark separated from raw holding close',()=>{const x=calculateDailyPortfolio([{date:'2025-01-01',type:'BUY',symbol:'BENCH',shares:1,amount:100}],{'2025-01-01':{BENCH:100},'2025-01-31':{BENCH:100}},['BENCH'],{'2025-01-01':{BENCH:90},'2025-01-31':{BENCH:100}});eq(periodReturn(x.history,x.cashFlows,'2025-01-01','2025-01-31','TWR'),0);eq(periodReturn(x.history,x.cashFlows,'2025-01-01','2025-01-31','TWR','BENCH'),1/9);eq(periodReturn(x.history,x.cashFlows,'2025-01-01','2025-01-31','MWR','BENCH'),1/9)});
test('prior quote available on non-trading inception day',()=>{const x=calculateDailyPortfolio([{date:'2025-01-04',type:'BUY',symbol:'TEST',shares:1,amount:100}],{'2025-01-03':{TEST:100},'2025-01-06':{TEST:110}},[]);eq(periodReturn(x.history,x.cashFlows,'2025-01-04','2025-01-06','TWR'),.1)});

test('annual TWR matches compounded calendar months and quarters', () => {
  const quotes = { '2024-12-31': { TEST: 100 } };
  for (let month = 0; month < 12; month += 1) {
    const close = new Date(Date.UTC(2025, month + 1, 0)).toISOString().slice(0, 10);
    quotes[close] = { TEST: 100 + 2 * (month + 1) };
  }
  const data = calculateDailyPortfolio([
    { date: '2024-12-31', type: 'BUY', symbol: 'TEST', shares: 1, amount: 100 },
  ], quotes, []);
  const measured = (start, end) => periodReturn(data.history, data.cashFlows, start, end, 'TWR');
  const annual = measured('2025-01-01', '2025-12-31');
  eq(annual, 0.24);
  for (const months of [1, 3]) {
    let chained = 1;
    for (let month = 0; month < 12; month += months) {
      const start = new Date(Date.UTC(2025, month, 1)).toISOString().slice(0, 10);
      const end = new Date(Date.UTC(2025, month + months, 0)).toISOString().slice(0, 10);
      chained *= 1 + measured(start, end);
    }
    eq(chained - 1, annual);
  }
});

test('TWR avoids shortening the benchmark window when the opening quote is missing', () => {
  const data = calculateDailyPortfolio(tx, prices, ['BENCH'], {
    '2025-02-01': { BENCH: 110 }, '2025-03-31': { BENCH: 121 },
  });
  assert.equal(periodReturn(data.history, data.cashFlows, '2025-02-01', '2025-03-31', 'TWR', 'BENCH'), null);
});

let kkpResponse;
await fundNav({ method: 'GET', url: '/api/fund-nav?symbol=KKP%20US500-UH-E' }, {
  setHeader() {}, end(body) { kkpResponse = JSON.parse(body); },
});
test('KKP NAV endpoint returns official prices throughout the holding window', () => {
  assert.equal(kkpResponse.navSource, 'KKPAM');
  assert.equal(kkpResponse.prices['2025-05-02'], 10.0117);
  assert.equal(kkpResponse.prices['2025-07-30'], 11.0149);
  assert.equal(kkpResponse.prices['2025-09-18'], 11.2669);
  const inWindow = Object.keys(kkpResponse.prices).filter(date => date >= '2025-05-02' && date <= '2025-09-18');
  assert.equal(inWindow.length, 88);
});

test('performance carries a quote over a weekend but rejects long missing history', () => {
  const data = calculateDailyPortfolio([
    { date: '2025-01-03', type: 'BUY', symbol: 'TEST', shares: 1, amount: 100 },
  ], { '2025-01-03': { TEST: 100 }, '2025-01-15': { TEST: 110 } }, [], null, { maxPriceAgeDays: 7 });
  assert.equal(data.history.find(point => point.date === '2025-01-05').totalValue, 100);
  assert.equal(data.history.find(point => point.date === '2025-01-11').hasUnpricedHoldings, true);
  assert.equal(periodReturn(data.history, data.cashFlows, '2025-01-03', '2025-01-15', 'TWR'), null);
});

test('transaction FX provenance distinguishes market history, actual THB cost and current fallback', () => {
  const sale = { id: 'fx-test', date: '2025-01-02', side: 'ขาย', currency: 'USD', units: 1, confirmedNet: 10, netThb: null, symbol: 'TEST' };
  assert.equal(toPortfolioTransaction(sale, 34, 34).fxSource, 'historical');
  assert.equal(toPortfolioTransaction(sale, 34, null).fxSource, 'current');
  assert.equal(toPortfolioTransaction({ ...sale, fx: 35 }, 34, null).fxSource, null);
  assert.equal(toPortfolioTransaction({ ...sale, side: 'ซื้อ', netThb: 337 }, 34, null).fxSource, null);
});

test('missing historical transaction FX blocks affected portfolio and cash-flow benchmark periods', () => {
  const data = calculateDailyPortfolio(tx, prices, ['BENCH']);
  const checked = (end, method, symbol) => periodReturn(data.history, data.cashFlows, '2025-01-01', end, method, symbol, false,
    { missingTransactionFxDate: '2025-02-01' });
  eq(checked('2025-01-31', 'TWR'), 0.1);
  assert.equal(checked('2025-03-31', 'TWR'), null);
  assert.equal(checked('2025-03-31', 'MWR', 'BENCH'), null);
  eq(checked('2025-03-31', 'TWR', 'BENCH'), 0.25);
});

test('USD price-only compares the portfolio with the calendar-year raw close on the same basis', () => {
  const priceSeries = (opening, closing) => {
    const prices = {};
    for (let day = 0; day <= 365; day += 1) {
      const date = new Date(Date.UTC(2025, 11, 31) + day * 86400000).toISOString().slice(0, 10);
      prices[date] = day === 365 ? closing : opening;
    }
    return prices;
  };
  const data = calculateUsdPricePerformance([
    { date: '2025-12-31', type: 'BUY', symbol: 'TEST', shares: 1, amount: 3300 },
    { date: '2026-04-01', type: 'DIVIDEND', symbol: 'TEST', amount: 330 },
  ], {
    TEST: { currency: 'USD', prices: priceSeries(100, 110) },
    SPY: { currency: 'USD', prices: priceSeries(681.95, 723.41), adjustedPrices: priceSeries(670, 723.41) },
  }, ['SPY'], {}, () => 33);
  const annual = symbol => periodReturn(data.history, data.cashFlows, '2026-01-01', '2026-12-31', 'TWR', symbol);
  eq(annual(), 0.1);
  assert.equal((annual('SPY') * 100).toFixed(2), '6.08');
  assert.equal(data.currentDividends, 0);
  const chart = cumulativeReturnSeries(data.history, data.cashFlows, '2026-01-01', '2026-12-31', 'TWR', 'SPY');
  assert.deepEqual(chart[0], { date: '2025-12-31', portfolio: 0, benchmark: 0 });
  assert.equal(chart.at(-1).date, '2026-12-31');
  eq(chart.at(-1).portfolio, annual());
  eq(chart.at(-1).benchmark, annual('SPY'));
});

test('cumulative chart leaves an unavailable series blank instead of giving it a zero baseline', () => {
  const data = calculateDailyPortfolio(tx, prices, ['BENCH'], {});
  const series = cumulativeReturnSeries(data.history, data.cashFlows, '2025-02-01', '2025-03-31', 'TWR', 'BENCH');
  assert.equal(series[0].portfolio, 0);
  assert.ok(series.every(point => point.benchmark === null));
});

test('confirmed IPO day is valued at recorded cost until an official fund NAV exists', () => {
  const trade = { date: '2026-02-18', type: 'BUY', symbol: 'TLWORLD-X', currency: 'THB', shares: 100, amount: 1000 };
  const navs = { '2026-02-19': 9.9999 };
  assert.deepEqual(tlworldSubscriptionAtCost([trade], navs), { date: trade.date, costPerUnit: 10 });
  assert.equal(tlworldSubscriptionAtCost([trade], {}), null);
  assert.equal(tlworldSubscriptionAtCost([trade], { ...navs, [trade.date]: 10.05 }), null);
});
