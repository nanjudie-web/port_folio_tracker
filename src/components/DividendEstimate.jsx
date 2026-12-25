import { useEffect, useRef, useState } from 'react';
import { dividendHoldings, estimateDividendPayments } from '../utils/dividendEstimates';

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' });
const shareFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 });
const numberFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function DividendEstimate({ transactions, masked }) {
  const [history, setHistory] = useState({});
  const [status, setStatus] = useState(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const groups = dividendHoldings(transactions);
  const end = dateFormat.format(new Date());
  const start = `${end.slice(0, 4)}-01-01`;
  const finished = groups.filter(group => history[group.key]);
  const unavailable = finished.filter(group => !history[group.key].data || history[group.key].data.ignored > 0);
  const estimates = finished.flatMap(group => {
    const data = history[group.key].data;
    if (!data) return [];
    const payments = estimateDividendPayments(group.trades, data.events, start, end);
    if (!payments.length) return [];
    return [{ ...group, ...data, payments, gross: payments.reduce((sum, payment) => sum + payment.gross, 0) }];
  }).sort((a, b) => a.currency.localeCompare(b.currency) || b.gross - a.gross);
  const totals = Object.entries(Object.groupBy(estimates, row => row.currency))
    .map(([currency, rows]) => [currency, rows.reduce((sum, row) => sum + row.gross, 0)]);
  const money = (currency, amount) => masked ? '••••••' : `${currency} ${numberFormat.format(amount)}`;

  async function refresh() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setHistory({});
    setStatus('loading');
    const queue = [...groups];
    await Promise.all(Array.from({ length: Math.min(queue.length, 4) }, async () => {
      while (queue.length && !controller.signal.aborted) {
        const group = queue.shift();
        let data = null;
        try {
          const params = new URLSearchParams({ symbol: group.symbol, market: group.market });
          const response = await fetch(`/api/dividend-history?${params}`, { signal: controller.signal });
          if (response.ok) data = await response.json();
        } catch { /* A failed symbol is reported separately from zero distributions. */ }
        if (!controller.signal.aborted) setHistory(previous => ({ ...previous, [group.key]: { data } }));
      }
    }));
    if (!controller.signal.aborted) setStatus('done');
  }

  return <div className="dividend-estimate">
    <h3>ปันผลและเงินจ่ายจากกองทุนประมาณการก่อนภาษี</h3>
    <p className="asset-return-note">หุ้นและ ETF สหรัฐฯ กับหุ้นไทยที่มีประวัติซื้อขาย คำนวณจากจำนวนหน่วยก่อนวัน XD และรวมตามวันจ่ายถึง {end} · ข้อมูลจาก Stock Analysis</p>
    <button type="button" className="btn btn-secondary" onClick={refresh} disabled={!groups.length || status === 'loading'}>
      {status === 'loading' ? 'กำลังโหลดปันผล…' : status === 'done' ? 'อัปเดตยอดประมาณการ' : 'คำนวณจากข้อมูลบนเว็บ'}
    </button>
    {!groups.length && <p className="asset-return-note">ยังไม่พบรายการซื้อขายของหุ้นหรือ ETF ที่รองรับ</p>}
    {status && <p className="asset-return-note" role="status">ตรวจแล้ว {finished.length}/{groups.length} สัญลักษณ์
      {unavailable.length > 0 && ` · ข้อมูลไม่ครบหรือโหลดไม่ได้: ${unavailable.map(group => group.symbol).join(', ')}`}
    </p>}
    {status === 'done' && !estimates.length && <p className="asset-return-note">ไม่พบเงินจ่ายที่มีสิทธิ์จากรายการที่ตรวจได้</p>}
    {totals.length > 0 && <>
      <p><strong>{unavailable.length || finished.length < groups.length ? 'รวมเฉพาะรายการที่ตรวจได้' : 'รวมประมาณการ'} · {totals.map(([currency, amount]) => money(currency, amount)).join(' · ')}</strong></p>
      <div className="table-container"><table className="data-table">
        <thead><tr><th scope="col">หุ้น / ETF</th><th scope="col">จำนวนรอบ</th><th scope="col">ประมาณการก่อนภาษี</th></tr></thead>
        <tbody>{estimates.map(row => <tr key={row.key}>
          <th scope="row"><details>
            <summary>{row.symbol}</summary>
            <ul>{row.payments.map(payment => <li key={`${payment.exDate}:${payment.payDate}:${payment.amount}`}>
              จ่าย {payment.payDate} · XD {payment.exDate} · {masked ? '••••••' : shareFormat.format(payment.shares)} หน่วย · {money(row.currency, payment.gross)}
            </li>)}</ul>
            <a href={row.source} target="_blank" rel="noreferrer">ดูประวัติการจ่าย</a>
          </details></th>
          <td>{row.payments.length}</td><td>{money(row.currency, row.gross)}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </div>;
}
