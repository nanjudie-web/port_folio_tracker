import { useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { periodReturn } from '../utils/periodReturns';

const tabs = ['Benchmark', 'Key Stats', 'P&L Breakdown', 'Gains & Returns'];
const pct = new Intl.NumberFormat('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const formatUsd = amount => usd.format(amount);
const fxPageSize = 10;

function change(value, prior, flow) {
  if (!Number.isFinite(value) || !Number.isFinite(prior) || !Number.isFinite(flow)) return null;
  const amount = value - prior - flow;
  const capital = prior + Math.max(flow, 0);
  return { amount, rate: capital > 0 ? amount / capital : null };
}

export default function PortfolioOverview({ portfolio, formatMoney, formatFunding, lastSynced, category, missing, hasManualNav, realized, unrealized, twr, mwr, holdingsCount, fxBreakdown = [], benchmarkFxReturns, masked, onToggleMask, costSummary }) {
  const [tab, setTab] = useState('Benchmark');
  const [range, setRange] = useState('ALL');
  const [fxPage, setFxPage] = useState(0);
  const { history, cashFlows, totalDeposits, totalWithdrawals, currentCash } = portfolio;
  const last = history.at(-1);
  const previous = history.at(-2);
  const earlier = history.at(-3);
  const knownValue = point => point && !point.hasUnpricedHoldings ? point.totalValue : null;
  const benchCovered = history.every(point => point.resolvedPrices?.QQQ > 0);
  const benchmark = point => benchCovered && point ? point.benchmarks?.QQQ : null;
  const cashValue = point => point?.totalInvested ?? null;
  const scoped = { ALL: null, '1M': 30, '3M': 90, '1Y': 365 }[range];
  const cutoff = last && scoped ? new Date(Date.parse(last.date) - scoped * 86400000).toISOString().slice(0, 10) : history[0]?.date;
  const opening = history.findLast(point => point.date < cutoff);
  const money = amount => Number.isFinite(amount) ? (masked ? '••••••' : formatMoney(amount)) : '—';
  const breakdown = (row, format) => <td className={row > 0 ? 'change-up' : row < 0 ? 'change-down' : undefined}>
    {masked ? '••••••' : format(row)}
  </td>;
  const fxTotals = useMemo(() => Object.fromEntries(['priceGainUsd', 'priceGain', 'fxGain', 'totalGain']
    .map(key => [key, fxBreakdown.reduce((total, row) => total + row[key], 0)])), [fxBreakdown]);
  const pageCount = Math.max(1, Math.ceil(fxBreakdown.length / fxPageSize));
  const page = Math.min(fxPage, pageCount - 1);
  const pageStart = page * fxPageSize;

  const cards = [
    { label: category === 'ทั้งหมด' ? 'ภาพรวมพอร์ตทั้งหมด' : category, value: knownValue, total: last?.totalValue, partial: missing, daily: !hasManualNav },
    { label: 'ถ้าลงทุนใน NASDAQ-100 (QQQ)', value: benchmark, total: benchmark(last), daily: true },
  ];
  if (!benchmarkFxReturns) cards.push({ label: 'ถ้าถือเงินสด', value: cashValue, total: cashValue(last), daily: true });
  const fxCards = benchmarkFxReturns ? [
    ['ผลจากราคาของที่ยังถือ (USD)', benchmarkFxReturns.priceReturn],
    ['ผลตอบแทนของที่ยังถือรวมค่าเงิน (THB)', benchmarkFxReturns.returnWithFx],
  ] : [];

  function summary(card) {
    const daily = (point, prior) => card.daily && point && prior
      ? change(card.value(point), card.value(prior), point.totalInvested - prior.totalInvested) : null;
    const net = last ? last.totalInvested - (opening?.totalInvested ?? 0) : 0;
    const rangeGain = change(card.value(last), opening ? card.value(opening) : 0, net);
    if (rangeGain) {
      const basis = range === 'ALL' ? last.totalInvested
        : (opening ? card.value(opening) : 0) + cashFlows
          .filter(flow => (!cutoff || flow.date >= cutoff) && flow.date <= last.date)
          .reduce((sum, flow) => sum + Math.max(-flow.amount, 0), 0);
      rangeGain.rate = basis > 0 ? rangeGain.amount / basis : null;
    }
    return <article key={card.label} className="overview-value">
      <h3>{card.label}</h3>
      <strong>{money(card.total)}</strong>
      {card.partial > 0 && <small>มูลค่าที่ประเมินได้ · ขาดราคา {card.partial} สินทรัพย์</small>}
      <div className="overview-range">
        <small>{range === 'ALL' ? 'กำไร/ขาดทุนเทียบเงินลงทุนสุทธิ' : `กำไร/ขาดทุน · ${range}`}</small>
        <div className={`overview-range-figures ${rangeGain?.amount > 0 ? 'change-up' : rangeGain?.amount < 0 ? 'change-down' : ''}`}>
          <strong>{Number.isFinite(rangeGain?.rate) ? pct.format(rangeGain.rate) : '—'}</strong>
          {Number.isFinite(rangeGain?.amount) && <span>{money(rangeGain.amount)}</span>}
        </div>
      </div>
      {[[last ? `วันล่าสุด · ${last.date}` : 'วันล่าสุด', daily(last, previous)], [previous ? `วันก่อน · ${previous.date}` : 'วันก่อน', daily(previous, earlier)]].map(([label, row], index) => (
        <div className="overview-change" key={index}>
          <span className={row?.amount > 0 ? 'change-up' : row?.amount < 0 ? 'change-down' : undefined}>
            {money(row?.amount)}{Number.isFinite(row?.rate) ? ` (${pct.format(row.rate)})` : ''}
          </span>
          <small>{label}</small>
        </div>
      ))}
    </article>;
  }

  const detail = {
    'Key Stats': [['จำนวนสินทรัพย์', holdingsCount], ['เงินสดในพอร์ต', money(currentCash)], ['เงินเข้าพอร์ต', formatFunding(totalDeposits)], ['เงินออกจากพอร์ต', formatFunding(totalWithdrawals)]],
    'P&L Breakdown': [['กำไร/ขาดทุนที่รับรู้และปันผล', money(realized)], ['กำไร/ขาดทุนที่ยังไม่รับรู้ (เฉพาะที่มีราคา)', money(unrealized)], ['กำไร/ขาดทุนที่ประเมินได้', money(realized + unrealized)]],
    'Gains & Returns': [['TWR · ทั้งช่วง', Number.isFinite(twr) ? pct.format(twr) : '—'], ['MWR · ทั้งช่วง', Number.isFinite(mwr) ? pct.format(mwr) : '—'], ['Simple Return · ทั้งช่วง', (() => {
      const result = tab === 'Gains & Returns' ? periodReturn(history, cashFlows, history[0]?.date, last?.date, 'SR') : null;
      return Number.isFinite(result) ? pct.format(result) : '—';
    })()]],
  };

  return <section className="glass-card portfolio-overview" aria-label="สรุปภาพรวมพอร์ต">
    <div className="overview-controls">
      <div className="overview-tabs" role="group" aria-label="ข้อมูลสรุป">
        {tabs.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      <div className="overview-options">
        {tab === 'Benchmark' && <select className="select-field" aria-label="ช่วงกำไรขาดทุน" value={range} onChange={event => setRange(event.target.value)}>
          {['ALL', '1M', '3M', '1Y'].map(option => <option key={option}>{option}</option>)}
        </select>}
        <button type="button" className="btn btn-secondary" aria-pressed={masked} aria-label={masked ? 'แสดงตัวเลขพอร์ต' : 'ซ่อนตัวเลขพอร์ต'} onClick={onToggleMask}>
          {masked ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
    {costSummary}
    {tab === 'Benchmark' ? <div className="overview-values">
      {cards.map(summary)}
      {fxCards.map(([label, rate]) => (
        <article key={label} className="overview-value">
          <h3>{label}</h3>
          <div className={rate > 0 ? 'change-up' : rate < 0 ? 'change-down' : undefined}>
            <strong>{Number.isFinite(rate) ? pct.format(rate) : '—'}</strong>
          </div>
          <small>เฉพาะรายการ USD ที่ยังถือและมีข้อมูลครบ · ทั้งช่วง</small>
        </article>
      ))}
    </div>
      : <dl className="overview-values">{detail[tab].map(([label, value]) => <div key={label} className="overview-value">
        <dt>{label}</dt><dd><strong>{value}</strong></dd>
      </div>)}</dl>}
    {tab === 'P&L Breakdown' && <div className="overview-fx-breakdown">
      <h3>แยกกำไรจากราคาและค่าเงิน</h3>
      <p className="overview-stamp">เฉพาะสถานะ USD ที่ยังถือและมีข้อมูลครบ ใช้ต้นทุนเฉลี่ยตามใบยืนยันซื้อ ส่วนกำไรจากราคาแปลงด้วยเรตเดียวกับมูลค่าพอร์ต</p>
      {fxBreakdown.length ? <div className="table-container"><table className="data-table">
        <thead><tr><th>สินทรัพย์</th><th>จากราคา (USD)</th><th>จากราคา (แปลงแล้ว)</th><th>จากค่าเงิน</th><th>กำไร/ขาดทุนรวม</th></tr></thead>
        <tbody>{fxBreakdown.slice(pageStart, pageStart + fxPageSize).map(row => <tr key={row.symbol}>
          <th scope="row">{row.symbol}</th>
          {breakdown(row.priceGainUsd, formatUsd)}{breakdown(row.priceGain, formatMoney)}
          {breakdown(row.fxGain, formatMoney)}{breakdown(row.totalGain, formatMoney)}
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">รวม {fxBreakdown.length} สินทรัพย์</th>
          {breakdown(fxTotals.priceGainUsd, formatUsd)}{breakdown(fxTotals.priceGain, formatMoney)}
          {breakdown(fxTotals.fxGain, formatMoney)}{breakdown(fxTotals.totalGain, formatMoney)}
        </tr></tfoot>
      </table></div> : <p className="overview-stamp">ยังไม่มีสถานะ USD ที่มีราคาและต้นทุนครบสำหรับแยกค่าเงิน</p>}
      {pageCount > 1 && <div className="ledger-pagination" aria-label="หน้าตารางกำไรขาดทุน">
        <span aria-live="polite">{pageStart + 1}–{Math.min(pageStart + fxPageSize, fxBreakdown.length)} จาก {fxBreakdown.length}</span>
        <button type="button" aria-label="หน้าก่อนหน้า" disabled={page === 0} onClick={() => setFxPage(page - 1)}>‹</button>
        <button type="button" aria-label="หน้าถัดไป" disabled={page >= pageCount - 1} onClick={() => setFxPage(page + 1)}>›</button>
      </div>}
    </div>}
    {lastSynced && <p className="overview-stamp">ซิงก์ธุรกรรมล่าสุด {lastSynced}</p>}
  </section>;
}
