import { useState } from 'react';
import DonutChart from './DonutChart';
import AIChatPanel from './AIChatPanel';
import { allocationGroup, groupOptions } from '../utils/allocationGroups';
import { calculateHoldingsPerformance } from '../utils/calculations';

const money = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
const measures = {
  'Market value': item => item.currentValue,
  Cost: item => item.costBasis,
  Gain: item => item.currentPrice > 0 ? Math.max(0, item.unrealizedGain) : 0,
  Loss: item => item.currentPrice > 0 ? Math.max(0, -item.unrealizedGain) : 0,
};

export default function Allocation({ portfolioData, transactions, masked, costSummary }) {
  const [measure, setMeasure] = useState('Market value');
  const [groupBy, setGroupBy] = useState('Sector');
  const [search, setSearch] = useState('');
  const { history, currentCash, currentValue } = portfolioData;
  const assets = new Map(transactions.map(trade => [trade.symbol, trade.assetClass]));
  const quotes = history.at(-1)?.resolvedPrices ?? {};
  const holdings = calculateHoldingsPerformance(transactions, quotes)
    .filter(holding => holding.sharesOwned > 0)
    .sort((a, b) => b.currentValue - a.currentValue);
  const missing = holdings.filter(holding => !(holding.currentPrice > 0)).length;
  const byTicker = holdings.map(holding => ({ label: holding.symbol, value: measures[measure](holding) }));
  if (measure === 'Market value' && currentCash > 0) byTicker.push({ label: 'เงินสด', value: currentCash });
  const grouped = new Map();
  for (const item of byTicker) {
    const category = allocationGroup(item.label, assets.get(item.label), groupBy);
    grouped.set(category, (grouped.get(category) ?? 0) + item.value);
  }
  const groupedData = Array.from(grouped, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const displayMoney = amount => masked ? '••••••' : money.format(amount);
  const ratio = amount => currentValue > 0 ? percent.format(amount / currentValue) : '—';

  return <div className="performance-page">
    <header><h1>Allocation</h1>{missing > 0 && <p className="performance-note">สัดส่วนมูลค่าคิดจากรายการที่มีราคาและเงินสด มี {missing} สินทรัพย์ที่ยังไม่มีราคา</p>}</header>
    <div className="gmail-import-controls" role="group" aria-label="เกณฑ์แสดงสัดส่วน">
      {Object.keys(measures).map(option => <button key={option} type="button" aria-pressed={measure === option} className={`btn ${measure === option ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMeasure(option)}>{option}</button>)}
    </div>
    <div className="allocation-charts">
      <section className="glass-card"><h2 className="card-title">แยกตามสินทรัพย์</h2><DonutChart data={byTicker} currency="THB" valueScale={1} masked={masked} /></section>
      <div className="allocation-side">
        <section className="glass-card">
          <h2 className="card-title">แยกตาม {groupBy}</h2>
          <div className="allocation-group-control range-control" role="group" aria-label="จัดกลุ่มสัดส่วน">
            {groupOptions.map(option => <button type="button" key={option} aria-pressed={groupBy === option}
              className={groupBy === option ? 'active' : undefined} onClick={() => setGroupBy(option)}>{option}</button>)}
          </div>
          <DonutChart key={groupBy} data={groupedData} currency="THB" valueScale={1} masked={masked} />
          {groupBy !== 'Asset Type' && grouped.has('กองทุน / ETF') && <p className="performance-note">กองทุนและ ETF แสดงรวมตามตัวกองทุน โดยไม่แจกแจงสินทรัพย์ภายใน</p>}
        </section>
        {masked ? <p className="glass-card">แสดงตัวเลขพอร์ตเพื่อเปิดแชต Portfolio AI</p>
          : <AIChatPanel portfolioData={portfolioData} holdings={holdings} currency="THB" initiallyOpen />}
      </div>
    </div>
    <div className="allocation-summary glass-card">
      {costSummary}
      <div>{missing ? 'มูลค่าที่ประเมินได้' : 'มูลค่าพอร์ต'}<strong>{displayMoney(currentValue)}</strong></div>
      <div>จำนวนสินทรัพย์<strong>{holdings.length}</strong></div>
      <div>เงินสด<strong>{displayMoney(currentCash)}</strong></div>
      <div>สัดส่วนเงินสด<strong>{ratio(currentCash)}</strong></div>
    </div>
    <section className="glass-card">
      <h2 className="card-title">สัดส่วนการถือครอง</h2>
      <input aria-label="ค้นหาสินทรัพย์" className="input-field" placeholder="ค้นหา ticker หรือรหัสกองทุน" value={search} onChange={event => setSearch(event.target.value)} />
      <div className="table-container"><table className="data-table">
        <thead><tr><th>สินทรัพย์</th><th>{groupBy}</th><th>สัดส่วน</th><th>หน่วย</th><th>ราคาต่อหน่วย</th><th>มูลค่า</th><th>กำไร/ขาดทุนที่ยังไม่รับรู้</th></tr></thead>
        <tbody>{holdings.filter(item => item.symbol.toLowerCase().includes(search.trim().toLowerCase())).map(item => {
          const priced = item.currentPrice > 0;
          return <tr key={item.symbol}>
            <th scope="row">{item.symbol}</th><td>{allocationGroup(item.symbol, assets.get(item.symbol), groupBy)}</td>
            <td>{priced ? ratio(item.currentValue) : '—'}</td><td>{item.sharesOwned.toLocaleString('en-US', { maximumFractionDigits: 8 })}</td>
            <td>{masked ? '••••••' : priced ? item.currentPrice.toLocaleString('th-TH', { maximumFractionDigits: 4 }) + ' บาท' : '—'}</td>
            <td>{priced ? displayMoney(item.currentValue) : '—'}</td>
            <td className={!priced ? undefined : item.unrealizedGain >= 0 ? 'change-up' : 'change-down'}>{priced ? displayMoney(item.unrealizedGain) : '—'}</td>
          </tr>;
        })}</tbody>
      </table></div>
    </section>
  </div>;
}
