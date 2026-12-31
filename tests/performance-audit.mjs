import assert from 'node:assert/strict';
import {calculateDailyPortfolio, calculateMWR} from '../src/utils/calculations.js';
import {periodReturn} from '../src/utils/periodReturns.js';
import fundNav from '../api/fund-nav.js';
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
