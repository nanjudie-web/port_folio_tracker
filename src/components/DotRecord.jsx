import { useState } from 'react';
import { DOT_URL } from '../utils/dotRecord';

const baht = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' });
const units = new Intl.NumberFormat('en-US', { maximumFractionDigits: 12 });

const categories = ['หุ้น', 'กองทุน', 'ETF'];

export default function DotRecord({ snapshot, busy, error, onRefresh, masked, costSummary }) {
  const [filter, setFilter] = useState('');
  const [category, setCategory] = useState('ทั้งหมด');

  const trades = snapshot?.trades ?? [];
  const inCategory = (trade, name) => name === 'ทั้งหมด' ||
    (name === 'อื่น ๆ' ? !categories.includes(trade.assetClass) : trade.assetClass === name);
  const selectedTrades = trades.filter(trade => inCategory(trade, category));
  const visible = selectedTrades.filter(trade =>
    trade.symbol.toLowerCase().includes(filter.trim().toLowerCase())
  ).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  return (
        <section className="glass-card" aria-labelledby="dot-record-title">
      <h2 className="card-title" id="dot-record-title">For Track · Dot record · อ่านอย่างเดียว</h2>
      <div className="gmail-import-controls">
        <a className="btn btn-secondary" href={DOT_URL} target="_blank" rel="noreferrer">เปิดชีทต้นทาง</a>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={onRefresh}>
          {busy ? 'กำลังซิงก์…' : 'รีเฟรชจากชีท'}
        </button>
        {snapshot && <input className="input-field" aria-label="ค้นหา ticker หรือรหัสกองทุน" placeholder="ค้นหา ticker หรือรหัสกองทุน" value={filter} onChange={event => setFilter(event.target.value)} />}
      </div>
      {error && <p className="change-down" role="alert">{error}</p>}
      {snapshot && <>
        {costSummary}
        {<div className="metrics-grid">
          {[...categories, 'อื่น ๆ'].map(name => {
            const group = trades.filter(trade => inCategory(trade, name));
            const totals = summarize(group);
            const localBuys = group.filter(trade => trade.side === 'ซื้อ' && trade.currency === 'THB' && trade.netThb === null && trade.confirmedNet !== null);
            const localTotal = localBuys.reduce((sum, trade) => sum + Math.round(Math.abs(trade.confirmedNet) * 100), 0) / 100;
            return (
              <button type="button" key={name} className="glass-card metric-card dot-category-card" aria-pressed={category === name} onClick={() => setCategory(category === name ? 'ทั้งหมด' : name)}>
                <span className="metric-label">{name} · {group.length} รายการ</span>
                <span className="metric-value">{masked ? '••••••' : totals.count ? baht.format(totals.amount) : '—'}</span>
                <span>ยอดซื้อสุทธิ (บาท) จาก {totals.count} รายการ</span>
                {localBuys.length > 0 && <span>ยอดซื้อ THB ตามใบยืนยัน {masked ? '••••••' : baht.format(localTotal)} · {localBuys.length} รายการ</span>}
              </button>
            );
          })}
        </div>}
        <div className="gmail-import-controls" role="group" aria-label="ประเภทสินทรัพย์">
          {['ทั้งหมด', ...categories, 'อื่น ๆ'].map(name => (
            <button key={name} type="button" className={`btn ${category === name ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>
          ))}
        </div>
        <p role="status">{visible.length} จาก {selectedTrades.length} รายการ · ข้ามรหัสซ้ำ {snapshot.duplicates}</p>
        <div className="table-container">
          <table className="data-table">
            <thead><tr><th>วันที่</th><th>สินทรัพย์</th><th>รายการ</th><th>หน่วยหลังแตกพาร์</th><th>ยอดซื้อสุทธิ (บาท)</th><th>ยอดตามใบยืนยัน</th><th>รหัสรายการ</th></tr></thead>
            <tbody>{visible.map(trade => (
              <tr key={trade.id}>
                <td>{trade.date || '—'}{trade.dateFromReference && ' *'}</td>
                <td>{trade.symbol} · {trade.assetClass}</td>
                <td>{trade.side}</td>
                <td>{units.format(trade.units)}</td>
                <td>{masked ? '••••••' : trade.netThb === null ? '—' : baht.format(trade.netThb)}</td>
                <td>{masked ? '••••••' : trade.confirmedNet === null ? '—' : `${trade.currency} ${units.format(trade.confirmedNet)}`}</td>
                <td>{trade.id}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p>* ใช้วันที่อ้างอิงจากชื่อไฟล์ตามชีท</p>
      </>}
        </section>
  );
}

function summarize(trades) {
  const priced = trades.filter(trade => trade.netThb !== null);
  return {
    count: priced.length,
    amount: priced.reduce((sum, trade) => sum + Math.round(trade.netThb * 100), 0) / 100,
  };
}
