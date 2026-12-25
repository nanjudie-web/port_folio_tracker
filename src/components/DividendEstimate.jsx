const shareFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 });
const numberFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rateFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export default function DividendEstimate({ summary, masked }) {
  const { end, rows, rate, totalThb, usd, thb, checked, count, unavailable, loading, refresh } = summary;
  const money = (currency, amount) => masked ? '••••••' : `${currency} ${numberFormat.format(amount)}`;

  return <div className="dividend-estimate">
    <h3>ปันผลและเงินจ่ายจากกองทุนประมาณการก่อนภาษี</h3>
    <p className="asset-return-note">หุ้นและ ETF สหรัฐฯ กับหุ้นไทยที่มีประวัติซื้อขาย คำนวณจากจำนวนหน่วยก่อนวัน XD และรวมตามวันจ่ายถึง {end} · ข้อมูลจาก Stock Analysis</p>
    <button type="button" className="btn btn-secondary" onClick={refresh} disabled={!count || loading}>
      {loading ? 'กำลังโหลดปันผล…' : 'อัปเดตยอดประมาณการ'}
    </button>
    {!count && <p className="asset-return-note">ยังไม่พบรายการซื้อขายของหุ้นหรือ ETF ที่รองรับ</p>}
    {count > 0 && <p className="asset-return-note" role="status">ตรวจแล้ว {checked}/{count} สัญลักษณ์
      {unavailable.length > 0 && ` · ข้อมูลไม่ครบหรือโหลดไม่ได้: ${unavailable.map(group => group.symbol).join(', ')}`}
    </p>}
    {!loading && count > 0 && !rows.length && <p className="asset-return-note">ไม่พบเงินจ่ายที่มีสิทธิ์จากรายการที่ตรวจได้</p>}
    {rows.length > 0 && <>
      <div>
        <p><strong>{loading || unavailable.length ? 'รวมเฉพาะรายการที่ตรวจได้' : 'รวมประมาณการ'} · {totalThb !== null ? money('THB', totalThb) : 'รออัตราแลกเปลี่ยน USD/THB'}</strong></p>
        <p className="asset-return-note">{money('THB', thb)} + {money('USD', usd)}
          {usd > 0 && rate !== null && ` × ${masked ? '••••••' : rateFormat.format(rate)} บาท/USD`}
        </p>
      </div>
      <div className="table-container"><table className="data-table">
        <thead><tr><th scope="col">หุ้น / ETF</th><th scope="col">จำนวนรอบ</th><th scope="col">ประมาณการก่อนภาษี</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.key}>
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
