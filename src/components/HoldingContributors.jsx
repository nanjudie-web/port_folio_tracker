import { useMemo, useState } from 'react';
import { holdingAttribution } from '../utils/holdingAttribution';

const baht = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 });
const points = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always' });

export default function HoldingContributors({ history, transactions, cashFlows, masked }) {
  const [range, setRange] = useState('1M');
  const [selected, setSelected] = useState(null);
  const attribution = useMemo(() => holdingAttribution(history, transactions, cashFlows, range), [history, transactions, cashFlows, range]);
  const selectedRow = attribution.rows.find(row => row.symbol === selected);
  const groups = [
    ['Top Contributors', attribution.rows.filter(row => row.impact > 0).slice(0, 3), 'change-up'],
    ['Top Detractors', attribution.rows.filter(row => row.impact < 0).reverse().slice(0, 3), 'change-down'],
  ];
  const money = (value, signed = false) => masked ? '••••••'
    : `${signed ? value < 0 ? '−' : '+' : ''}${baht.format(Math.abs(value))}`;
  return <div className="holding-contributors">
    <div className="holding-contributor-header">
      <h3>ผลกระทบต่อพอร์ตตามช่วงเวลา</h3>
      <div className="range-control" role="group" aria-label="ช่วงเวลาไฮไลต์">
        {['1M', '3M', 'YTD'].map(option => <button type="button" key={option} aria-pressed={range === option}
          className={range === option ? 'active' : ''} onClick={() => { setRange(option); setSelected(null); }}>{option}</button>)}
      </div>
    </div>
    <div className="holding-contributor-grid">
      {groups.map(([name, rows, tone]) => <section key={name} className="holding-contributor-group" aria-label={name}>
        <h4>{name}</h4>
        {rows.length ? <table>
          <thead><tr><th scope="col">สินทรัพย์</th><th scope="col">ผลกระทบ</th><th scope="col">จุดเปอร์เซ็นต์</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.symbol}>
            <th scope="row"><button type="button" className="dashboard-detail-link" aria-expanded={selected === row.symbol}
              aria-controls={selected === row.symbol ? 'holding-contribution-details' : undefined}
              onClick={() => setSelected(selected === row.symbol ? null : row.symbol)}>{row.symbol}</button></th>
            <td className={tone}>{money(row.impact, true)}</td>
            <td className={tone}>{row.points === null ? '—' : points.format(row.points)}</td>
          </tr>)}</tbody>
        </table> : <p className="asset-return-note">ไม่มีรายการในกลุ่มนี้จากข้อมูลที่คำนวณได้</p>}
      </section>)}
    </div>
    {selectedRow && <section className="holding-contribution-details" id="holding-contribution-details" aria-label={`รายละเอียด ${selectedRow.symbol}`}>
      <h4>{selectedRow.symbol} · รายละเอียดผลกระทบ</h4>
      <dl className="holding-highlight-grid">
        {[['มูลค่าต้นช่วง', selectedRow.opening], ['มูลค่าปลายช่วง', selectedRow.closing],
          ['ยอดซื้อ', selectedRow.buys], ['ยอดขายสุทธิ', selectedRow.sales],
          ['ปันผลสุทธิที่บันทึก', selectedRow.dividends], ['ผลกระทบสุทธิ', selectedRow.impact, true]]
          .map(([label, value, signed]) => <div key={label}><dt>{label}</dt><dd>{money(value, signed)}</dd></div>)}
      </dl>
    </section>}
    <p className="asset-return-note">
      {attribution.start && `${attribution.start} ถึง ${attribution.end} · `}
      คิดเฉพาะผลในช่วงที่เลือก รวมรายการที่ขายแล้วและปันผลสุทธิที่บันทึกไว้
      จุดเปอร์เซ็นต์เทียบมูลค่าต้นช่วงบวกเงินเข้าระหว่างช่วง
      {attribution.missing > 0 && ` · ขาดราคาต้นหรือปลายช่วง ${attribution.missing} รายการ`}
      {attribution.base === null && ' · ฐานเงินลงทุนยังไม่ครบสำหรับคำนวณจุดเปอร์เซ็นต์'}
    </p>
  </div>;
}
