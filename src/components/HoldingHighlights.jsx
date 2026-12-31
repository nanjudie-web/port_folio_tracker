const amount = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('th-TH', { style: 'percent', signDisplay: 'always', maximumFractionDigits: 2 });

export default function HoldingHighlights({ holdings, history, transactions, cashFlows, masked, totalLabel }) {
  const eligible = holdings.filter(row => row.sharesOwned > 0 && row.currentValue >= 1 && row.currentPrice > 0 &&
    row.costBasis > 0 && Number.isFinite(row.unrealizedGain) && Number.isFinite(row.unrealizedGainPct));
  const rankings = eligible.reduce((result, row) => {
    if (row.unrealizedGain > 0 && (!result.gain || row.unrealizedGain > result.gain.unrealizedGain)) result.gain = row;
    if (row.unrealizedGain < 0 && (!result.loss || row.unrealizedGain < result.loss.unrealizedGain)) result.loss = row;
    if (row.unrealizedGainPct > 0 && (!result.rate || row.unrealizedGainPct > result.rate.unrealizedGainPct)) result.rate = row;
    return result;
  }, {});
  const cards = [
    ['กำไรสูงสุด (บาท)', rankings.gain, 'ไม่พบรายการกำไรในข้อมูลที่ประเมินได้', false],
    ['ดึงพอร์ตลงมากสุด (บาท)', rankings.loss, 'ไม่พบรายการขาดทุนในข้อมูลที่ประเมินได้', false],
    ['ผลตอบแทนสูงสุด (%)', rankings.rate, 'ไม่พบรายการผลตอบแทนบวกในข้อมูลที่ประเมินได้', true],
  ];

  return <section className="glass-card holding-highlights" aria-label="ไฮไลต์พอร์ต">
    <h2>ไฮไลต์พอร์ต</h2>
    <p className="asset-return-note">{totalLabel ?? 'จำนวนสินทรัพย์ทั้งหมด'}: <strong>{holdings.filter(row => row.sharesOwned > 0).length}</strong></p>
    {eligible.length > 0 ? <>
      <dl className="holding-highlight-grid">
        {cards.map(([label, row, empty, rateFirst]) => {
          const cash = row && (masked ? '••••••' : `${row.unrealizedGain < 0 ? '−' : '+'}${amount.format(Math.abs(row.unrealizedGain))}`);
          const rate = row && percent.format(row.unrealizedGainPct);
          return <div key={label}>
            <dt>{label}</dt>
            <dd>{row ? <>
              <strong>{row.symbol}</strong>
              <span className={row.unrealizedGain < 0 ? 'change-down' : 'change-up'}>
                {rateFirst ? rate : cash} <small>({rateFirst ? cash : rate})</small>
              </span>
            </> : <small>{empty}</small>}</dd>
          </div>;
        })}
      </dl>
      <p className="asset-return-note">กำไร/ขาดทุนที่ยังไม่รับรู้ในบาท รวมผลค่าเงิน · รายการที่มีต้นทุนครบและมูลค่าที่ถืออย่างน้อย ฿1</p>
    </> : <p className="asset-return-note">ยังไม่มีรายการที่ถือและมีราคาและต้นทุนครบสำหรับจัดอันดับ</p>}
    <HoldingContributors history={history} transactions={transactions} cashFlows={cashFlows} masked={masked} />
  </section>;
}
import HoldingContributors from './HoldingContributors';

