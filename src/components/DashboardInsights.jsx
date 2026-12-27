import DividendEstimate from './DividendEstimate';

const yearFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', year: 'numeric' });
const dividendBaht = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' });

export default function DashboardInsights({ transactions, holdings, fxRows, quotes, manualNav, asOf, formatMoney, netGain, masked, dividendEstimate }) {
  const open = holdings.filter(row => row.sharesOwned > 0);
  const fxBySymbol = new Map(fxRows.map(row => [row.symbol, row]));
  const priceGain = fxRows.reduce((total, row) => total + row.priceGain, 0);
  const fxGain = fxRows.reduce((total, row) => total + row.fxGain, 0);
  const otherOpenGain = open.filter(row => row.currentPrice > 0 && !fxBySymbol.has(row.symbol))
    .reduce((total, row) => total + row.unrealizedGain, 0);
  const realized = holdings.reduce((total, row) => total + row.realizedGain, 0);
  const dividends = transactions.filter(row => row.type === 'DIVIDEND');
  const dividendTotal = dividends.reduce((total, row) => total + row.amount, 0);
  const year = yearFormatter.format(new Date());
  const bySymbol = new Map();
  for (const row of dividends.filter(row => row.date?.startsWith(`${year}-`))) {
    const group = bySymbol.get(row.symbol) ?? { net: 0, tax: 0, count: 0, taxCount: 0 };
    group.net += row.amount;
    group.count += 1;
    if (Number.isFinite(row.withholdingTax)) {
      group.tax += row.withholdingTax;
      group.taxCount += 1;
    }
    bySymbol.set(row.symbol, group);
  }
  const yearly = [...bySymbol].sort(([, a], [, b]) => b.net - a.net);
  const yearlyTotal = yearly.reduce((total, [, row]) => total + row.net, 0);
  const fees = transactions.filter(row => Number.isFinite(row.fee));
  const taxes = transactions.filter(row => Number.isFinite(row.withholdingTax));
  const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);
  const explained = priceGain + fxGain + otherOpenGain + realized + dividendTotal;
  const unassigned = Number.isFinite(netGain) && Math.abs(netGain - explained) >= 0.01 ? netGain - explained : null;
  const dataRows = open.map(holding => {
    const quote = quotes?.[holding.symbol];
    const manual = manualNav[holding.symbol];
    const date = Object.keys(quote?.prices ?? {}).filter(day => day <= asOf && quote.prices[day] > 0).sort().at(-1);
    const rateDate = quote?.currency === 'USD' && date
      ? Object.keys(quotes?.['THB=X']?.prices ?? {}).filter(day => day <= date && quotes['THB=X'].prices[day] > 0).sort().at(-1)
      : null;
    return { holding, quote, manual, date, rateDate };
  });

  return <>
    <details id="dashboard-pnl" className="glass-card dashboard-details">
      <summary>ที่มาของกำไร/ขาดทุน</summary>
      <dl className="insight-metrics">
        {[
          ['จากราคาของสถานะ USD ที่ยังถือ (แปลงแล้ว)', fxRows.length ? priceGain : null],
          ['จากค่าเงินของสถานะ USD ที่ยังถือ', fxRows.length ? fxGain : null],
          ['กำไร/ขาดทุนค้างรับของสถานะอื่นที่มีราคา', otherOpenGain],
          ['กำไร/ขาดทุนที่รับรู้จากการขาย', realized],
          ['ปันผลสุทธิที่บันทึกไว้', dividends.length ? dividendTotal : null],
          ['ส่วนต่างจากยอดเทียบเงินลงทุนสุทธิ', unassigned],
        ].filter(([label, value]) => value !== null || !label.startsWith('ส่วนต่าง')).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{Number.isFinite(value) ? formatMoney(value) : '—'}</dd></div>
        )}
      </dl>
      <p className="asset-return-note">กำไรที่แยกได้อิงรายการที่มีข้อมูล ราคาที่ขาดและรายการเงินสดอาจทำให้ยอดต่างจากกำไรเทียบเงินลงทุนสุทธิ</p>
      <dl className="insight-metrics">
        <div><dt>ค่าธรรมเนียมตามใบยืนยัน ({fees.length}/{transactions.length} รายการ)</dt><dd>{fees.length ? formatMoney(sum(fees, 'fee')) : '—'}</dd></div>
        <div><dt>ภาษีหัก ณ ที่จ่ายตามใบยืนยัน ({taxes.length}/{transactions.length} รายการ)</dt><dd>{taxes.length ? formatMoney(sum(taxes, 'withholdingTax')) : '—'}</dd></div>
      </dl>
      <p className="asset-return-note">ต้นทุนและรายรับใช้ยอดสุทธิตามใบยืนยัน จึงไม่หักค่าธรรมเนียมและภาษีซ้ำจากกำไรด้านบน</p>
    </details>

    <details className="glass-card dashboard-details">
      <summary>ราคา NAV และอัตราแลกเปลี่ยน</summary>
      <div className="table-container"><table className="data-table">
        <thead><tr><th scope="col">สินทรัพย์</th><th scope="col">ราคา / NAV ณ วันที่</th><th scope="col">FX อ้างอิง ณ วันที่</th><th scope="col">สถานะ</th></tr></thead>
        <tbody>{dataRows.map(({ holding, quote, manual, date, rateDate }) => <tr key={holding.symbol}>
          <th scope="row">{holding.symbol}</th>
          <td>{holding.currentPrice > 0 ? manual?.date ?? quote?.latestNavDate ?? date ?? '—' : '—'}</td>
          <td>{holding.currentPrice > 0 && !manual && quote?.currency === 'USD' ? rateDate ?? 'เรตสำรอง / ไม่มีวันที่' : '—'}</td>
          <td>{holding.currentPrice <= 0 ? 'ขาดราคา'
            : manual ? 'NAV ที่กรอกเอง'
              : quote?.fromCache ? 'ราคาที่บันทึกไว้'
                : quote?.navSource ?? quote?.spotSource ?? (date ? 'ราคาล่าสุดที่มี' : 'ราคาอ้างอิงจากรายการซื้อขาย')}</td>
        </tr>)}</tbody>
      </table></div>
      {!open.length && <p className="asset-return-note">ยังไม่มีสถานะที่ถืออยู่</p>}
    </details>

    <details className="glass-card dashboard-details dividend-disclosure" id="dividend-income">
      <summary><span>เงินปันผลปี {year}</span>
        {Number.isFinite(dividendEstimate.totalThb) && <small className="asset-return-note dividend-disclosure-total">
          ประมาณการก่อนภาษี {masked ? '••••••' : dividendBaht.format(dividendEstimate.totalThb)}
        </small>}
      </summary>
      <DividendEstimate summary={dividendEstimate} masked={masked} />
      <h3>ปันผลสุทธิที่ได้รับจริง</h3>
      {yearly.length ? <>
        <p>ยอดสุทธิที่บันทึกไว้ <strong>{formatMoney(yearlyTotal)}</strong></p>
        <div className="table-container"><table className="data-table">
          <thead><tr><th scope="col">หุ้น / กองทุน</th><th scope="col">จำนวนครั้ง</th><th scope="col">สุทธิ</th><th scope="col">ภาษีที่บันทึกไว้</th></tr></thead>
          <tbody>{yearly.map(([symbol, row]) => <tr key={symbol}><th scope="row">{symbol}</th><td>{row.count}</td>
            <td>{formatMoney(row.net)}</td><td>{row.taxCount ? formatMoney(row.tax) : '—'}
              {row.taxCount > 0 && row.taxCount < row.count && ` (${row.taxCount}/${row.count})`}</td></tr>)}</tbody>
        </table></div>
      </> : <p className="asset-return-note">ยังไม่พบรายการรับปันผลปีนี้ในข้อมูลที่ซิงก์ ยอดเงินจริงอาจอยู่ในรายการเดินบัญชีของโบรกเกอร์</p>}
    </details>
  </>;
}
