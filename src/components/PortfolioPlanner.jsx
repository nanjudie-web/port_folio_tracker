import { useState } from 'react';
import { planCashAllocation } from '../utils/portfolioPlanning';

const targetKey = 'portfolio_group_targets';
const percent = new Intl.NumberFormat('th-TH', { style: 'percent', maximumFractionDigits: 2 });
const baht = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 2 });

export default function PortfolioPlanner({ valuations, masked }) {
  const [targets, setTargets] = useState(() => {
    try { return JSON.parse(localStorage.getItem(targetKey)) ?? {}; } catch { return {}; }
  });
  const [budget, setBudget] = useState('');
  const groups = Object.entries(valuations).map(([id, group]) => ({ id, ...group, target: Number(targets[id] || 0) }));
  const total = groups.reduce((sum, group) => sum + group.currentValue, 0);
  const targetTotal = groups.reduce((sum, group) => sum + group.target, 0);
  const incomplete = groups.some(group => !group.available || group.incomplete || group.missingPrices);
  const plan = incomplete ? null : planCashAllocation(groups, Number(budget));
  const weight = value => Number.isFinite(value) ? percent.format(value) : '—';

  function updateTarget(id, value) {
    const next = { ...targets, [id]: value };
    setTargets(next);
    try { localStorage.setItem(targetKey, JSON.stringify(next)); } catch { /* Private storage may be unavailable. */ }
  }

  return <details className="glass-card dashboard-details">
    <summary>สัดส่วนเป้าหมายและจำลองเงินเติม</summary>
    <p className="asset-return-note">เป้าหมายคิดจากมูลค่าสินทรัพย์ที่ถือ เงินเติมแบ่งตามส่วนที่ขาดจากเป้าหมายโดยใช้มูลค่าปัจจุบัน และไม่มีการขายจำลอง</p>
    {!masked && <label className="planner-budget">เงินที่จะเติม (บาท)
      <input type="number" min="0" step="0.01" value={budget} placeholder="0" onChange={event => setBudget(event.target.value)} />
    </label>}
    <div className="table-container">
      <table className="data-table">
        <thead><tr>
          <th scope="col">หมวด</th><th scope="col">ตอนนี้</th><th scope="col">เป้าหมาย (%)</th>
          <th scope="col">ต่างจากเป้า</th>{!masked && <th scope="col">เติมเงิน (บาท)</th>}<th scope="col">หลังเติม</th>
        </tr></thead>
        <tbody>{groups.map((group, index) => {
          const current = !incomplete && total > 0 ? group.currentValue / total : null;
          const gap = current !== null && Number(targets[group.id]) >= 0 && group.target <= 100
            ? group.target - current * 100 : null;
          return <tr key={group.id}>
            <th scope="row">{group.label}</th>
            <td>{weight(current)}</td>
            <td><input aria-label={`เป้าหมาย ${group.label} (%)`} type="number" min="0" max="100" step="0.01"
              value={targets[group.id] ?? ''} onChange={event => updateTarget(group.id, event.target.value)} /></td>
            <td>{gap === null ? '—' : `${gap.toFixed(2)} จุดเปอร์เซ็นต์`}</td>
            {!masked && <td>{plan && budget !== '' ? baht.format(plan[index].add) : '—'}</td>}
            <td>{masked || budget === '' ? '—' : weight(plan?.[index]?.projectedWeight)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <p className="asset-return-note" role="status">{incomplete ? 'รอราคาหรือข้อมูลสินทรัพย์ให้ครบก่อนคำนวณ'
      : Math.abs(targetTotal - 100) > 1e-6 ? `เป้าหมายรวม ${targetTotal.toFixed(2)}% · กรอกให้ครบ 100%`
        : !plan ? 'ตรวจสอบเป้าหมายแต่ละหมวดและยอดเงินที่จะเติม' : 'เป้าหมายรวม 100%'}</p>
  </details>;
}
