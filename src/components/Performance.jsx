import { useState } from 'react';
import { periodReturn } from '../utils/periodReturns';

const percent = new Intl.NumberFormat('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 });
const nextDay = date => new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
const signedPoints = new Intl.NumberFormat('en-US', { signDisplay: 'exceptZero', maximumFractionDigits: 2 });
const shiftMonths = (date, months) => {
  const shifted = new Date(date);
  const day = shifted.getUTCDate();
  shifted.setUTCDate(1);
  shifted.setUTCMonth(shifted.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  return shifted.toISOString().slice(0, 10);
};

function ReturnCell({ value, heatmap = false, difference = false }) {
  const finite = Number.isFinite(value);
  const intensity = finite ? Math.min(Math.abs(value) / 0.15, 1) : 0;
  const shade = intensity ? 0.14 + intensity * 0.58 : 0;
  const color = value > 0 ? '19 139 96' : '191 54 68';
  return <td
    className={heatmap ? 'performance-heat-cell' : value > 0 ? 'change-up' : value < 0 ? 'change-down' : undefined}
    style={heatmap && shade ? { backgroundColor: `rgb(${color} / ${shade})` } : undefined}
  >
    {finite ? difference ? `${signedPoints.format(value * 100)} pp` : percent.format(value) : '—'}
  </td>;
}

export default function Performance({ portfolioData, benchmarksList, onAddBenchmark, masked, costSummary }) {
  const [method, setMethod] = useState('TWR');
  const [frequency, setFrequency] = useState('Monthly');
  const [benchmark, setBenchmark] = useState('SPY');
  const [ticker, setTicker] = useState('');
  const [status, setStatus] = useState('');
  const { history, cashFlows, currentValue } = portfolioData;
  const first = history[0]?.date;
  const last = history.at(-1);
  const end = last?.date;
  const missingPriceDays = history.filter(point => point.hasUnpricedHoldings).length;
  const windows = [['1M', -1], ['3M', -3], ['6M', -6], ['1Y', -12], ['2Y', -24], ['5Y', -60]];
  const ranges = end ? [
    ...windows.slice(0, 3).map(([label, months]) => [label, nextDay(shiftMonths(end, months))]),
    ['YTD', `${end.slice(0, 4)}-01-01`],
    ...windows.slice(3).map(([label, months]) => [label, nextDay(shiftMonths(end, months))]),
    ['All', first], ['Annualized', first],
  ] : [];
  const value = (start, finish, symbol, annualized) => periodReturn(history, cashFlows, start, finish, method, symbol, annualized);
  const buckets = new Map();
  for (const point of history) {
    const year = point.date.slice(0, 4);
    const key = frequency === 'Monthly' ? point.date.slice(0, 7)
      : frequency === 'Quarterly' ? `${year} Q${Math.ceil(Number(point.date.slice(5, 7)) / 3)}` : year;
    if (!buckets.has(key)) buckets.set(key, { start: point.date, end: point.date });
    else buckets.get(key).end = point.date;
  }
  const historical = [...buckets].reverse().map(([label, dates]) => {
    const year = Number(dates.start.slice(0, 4));
    const month = Number(dates.start.slice(5, 7));
    const span = frequency === 'Monthly' ? 1 : frequency === 'Quarterly' ? 3 : 12;
    const openingMonth = Math.floor((month - 1) / span) * span;
    const calendarStart = new Date(Date.UTC(year, openingMonth, 1)).toISOString().slice(0, 10);
    const calendarEnd = new Date(Date.UTC(year, openingMonth + span, 0)).toISOString().slice(0, 10);
    return {
      label, partial: dates.start > calendarStart || dates.end < calendarEnd,
      portfolio: value(dates.start, dates.end), benchmark: value(dates.start, dates.end, benchmark),
    };
  });
  const chartPeriods = historical.slice(0, 12).reverse();
  const chartMax = Math.max(0.01, ...chartPeriods.flatMap(row => [Math.abs(row.portfolio ?? 0), Math.abs(row.benchmark ?? 0)]));

  async function add(event) {
    event.preventDefault();
    const symbol = ticker.trim().toUpperCase();
    if (!symbol) return;
    setStatus('กำลังโหลดราคา…');
    try {
      await onAddBenchmark(symbol);
      setBenchmark(symbol);
      setTicker('');
      setStatus('');
    } catch (error) {
      setStatus(error.message);
    }
  }

  return <div className="performance-page">
    <header>
      <h1>Performance</h1>
      <p>มูลค่าพอร์ต {masked ? '••••••' : last && !last.hasUnpricedHoldings ? money.format(currentValue) : '—'} {end && `· ${end}`}</p>
    </header>
    <section className="glass-card">
      <h2 className="card-title">Total Return vs Benchmarks</h2>
      {costSummary}
      <div className="gmail-import-controls" role="group" aria-label="วิธีคำนวณผลตอบแทน">
        {['TWR', 'MWR', 'SR'].map(option => <button key={option} type="button" className={`btn ${method === option ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={method === option} onClick={() => setMethod(option)}>{option === 'SR' ? 'Simple Return' : option}</button>)}
      </div>
      <div className="table-container"><table className="data-table">
        <thead><tr><th>Benchmark</th>{ranges.map(([label]) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{[{ name: 'Portfolio' }, ...benchmarksList].map(({ name, symbol }) => (
          <tr key={symbol ?? 'portfolio'}>
            <th scope="row">{symbol ?? name}</th>
            {ranges.map(([label, start]) => <ReturnCell key={label} value={start < first && label !== 'YTD' ? null : value(start, end, symbol, label === 'Annualized')} />)}
          </tr>
        ))}</tbody>
      </table></div>
      <p className="performance-note">ผลตอบแทนเป็นเงินบาท · Benchmark ใช้ราคาที่ปรับเงินปันผล (Adjusted Close) · — หมายถึงข้อมูลไม่ครบหรือคำนวณไม่ได้</p>
      <p className="performance-note">ผลตอบแทนพอร์ตอยู่ระหว่างกระทบยอดกับ Statement · ใช้กระแสเงินสดที่ประมาณจากธุรกรรมและรวมเฉพาะปันผลที่บันทึกแล้ว{missingPriceDays > 0 && ` · ขาดราคาของสินทรัพย์ที่ถืออย่างน้อยหนึ่งรายการใน ${missingPriceDays.toLocaleString('th-TH')} วัน`}</p>
    </section>
    <section className="glass-card">
      <h2 className="card-title">Historical Return</h2>
      <div className="gmail-import-controls">
        <select className="select-field" aria-label="ช่วงเวลา" value={frequency} onChange={event => setFrequency(event.target.value)}>
          {['Monthly', 'Quarterly', 'Annually'].map(option => <option key={option}>{option}</option>)}
        </select>
        <select className="select-field" aria-label="Benchmark" value={benchmark} onChange={event => setBenchmark(event.target.value)}>
          {benchmarksList.map(({ symbol }) => <option key={symbol}>{symbol}</option>)}
        </select>
        <form className="gmail-import-controls" onSubmit={add}>
          <input className="input-field" aria-label="Ticker benchmark" placeholder="เพิ่ม ticker" value={ticker} onChange={event => setTicker(event.target.value)} />
          <button className="btn btn-secondary" type="submit">เพิ่ม</button>
        </form>
      </div>
      {status && <p role="status">{status}</p>}
      <div className="period-bars" aria-label={`ผลตอบแทนย้อนหลังของพอร์ตและ ${benchmark}`}>
        {chartPeriods.map(row => <div className="period-bar-group" key={row.label}>
          <div className="period-bar-plot">
            {[row.portfolio, row.benchmark].map((result, index) => Number.isFinite(result) && <span
              key={index}
              title={`${index === 0 ? 'Portfolio' : benchmark} ${percent.format(result)}`}
              style={{ left: index === 0 ? '27%' : '51%', height: `${Math.abs(result) / chartMax * 48}%`, [result >= 0 ? 'bottom' : 'top']: '50%', background: result >= 0 ? 'var(--color-success)' : 'var(--color-error)', opacity: index === 0 ? 1 : .45 }}
            />)}
          </div>
          <small>{row.label}</small>
        </div>)}
      </div>
      <div className="table-container"><table className="data-table performance-heatmap">
        <thead><tr><th>Period</th><th>Portfolio</th><th>{benchmark}</th><th>vs {benchmark}</th></tr></thead>
        <tbody>{historical.map(row => <tr key={row.label}>
          <th scope="row">{row.label}{row.partial ? ' *' : ''}</th><ReturnCell heatmap value={row.portfolio} /><ReturnCell heatmap value={row.benchmark} />
          <ReturnCell heatmap difference value={row.portfolio === null || row.benchmark === null ? null : row.portfolio - row.benchmark} />
        </tr>)}</tbody>
      </table></div>
      <p className="performance-note">* ช่วงเริ่มลงทุนหรือช่วงล่าสุด อาจไม่เต็มช่วงปฏิทิน · vs Benchmark แสดงส่วนต่างเป็นจุดเปอร์เซ็นต์</p>
    </section>
  </div>;
}
