import { ASSET_SHEET_URL, assetPortfolios, summarizeAssetTrades } from '../utils/assetPortfolios';

const quantityFormat = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 12 });
const pct = new Intl.NumberFormat('th-TH', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });
const allocationPct = new Intl.NumberFormat('th-TH', { style: 'percent', maximumFractionDigits: 2 });
const baht = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' });
const summaryBaht = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const quoteTime = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' });
const format = (value, formatter, masked) => masked ? '••••••' : Number.isFinite(value) ? formatter.format(value) : '—';
const returnColor = value => value > 0 ? 'change-up' : value < 0 ? 'change-down' : '';
const netCapitalHint = 'เงินเข้าพอร์ตหักเงินที่ถอนออก รวมเงินเข้าที่ระบบอนุมานจากรายการซื้อขาย';

export function PortfolioCostSummary({ currentInvested, buys, masked, scope }) {
  return <dl className="portfolio-cost" aria-label={`เงินลงทุนและยอดซื้อ ${scope}`}>
    <div><dt title={netCapitalHint}>เงินลงทุนสุทธิ</dt><dd>{format(currentInvested, summaryBaht, masked)}</dd></div>
    <div><dt>ยอดซื้อสะสม</dt><dd>{format(buys, summaryBaht, masked)}</dd></div>
  </dl>;
}

export function PortfolioReturnSummary({ totals, portfolio, masked, valuations }) {
  const incomplete = Object.values(valuations).some(value => !value.available || value.incomplete);
  const { currentInvested, currentCash, currentValue } = portfolio;
  const gain = incomplete || totals.missingPrices > 0 ? null : currentValue - currentInvested;
  return <section className="portfolio-return-summary" aria-label="ผลกำไรขาดทุนแยกตามประเภทสินทรัพย์">
    <article className="glass-card portfolio-total-card">
      <h2>ภาพรวมพอร์ตทั้งหมด</h2>
      <dl className="portfolio-total-metrics">
        <div><dt title={netCapitalHint}>เงินลงทุนสุทธิ</dt><dd>{format(currentInvested, summaryBaht, masked)}</dd></div>
        <div>
          <dt>กำไร/ขาดทุนเทียบเงินลงทุนสุทธิ</dt>
          <dd className={returnColor(gain)}>
            <strong className="asset-return-rate">{format(gain !== null && currentInvested > 0 ? gain / currentInvested : null, pct)}</strong>
            <span>{format(gain, summaryBaht, masked)}</span>
          </dd>
        </div>
        <div><dt>มูลค่าที่ถือ</dt><dd>{format(totals.currentValue, summaryBaht, masked)}</dd></div>
        <div><dt>ยอดซื้อสะสม</dt><dd>{format(totals.buyCost, summaryBaht, masked)}</dd></div>
      </dl>
      {totals.missingPrices > 0 && <p className="asset-return-note">ขาดราคา {totals.missingPrices} สินทรัพย์ · มูลค่าที่ถือแสดงเฉพาะส่วนที่มีราคา</p>}
      {incomplete && <p className="asset-return-note">ยอดรวมอิงรายการที่อ่านและคำนวณได้แล้ว</p>}
    </article>
    <AssetReturnCards valuations={valuations} masked={masked} allocationBase={totals.currentValue + currentCash} />
  </section>;
}

export function AssetReturnCards({ valuations, masked, showGoldQuote = false, allocationBase = null }) {
  const entries = Object.entries(valuations);
  return (
    <section aria-label="กำไรขาดทุนแต่ละประเภทสินทรัพย์">
      <div className={`metrics-grid asset-return-grid ${entries.length === 1 ? 'asset-return-grid-single' : ''}`}>
        {entries.map(([asset, value]) => {
          const show = (amount, formatter) => format(value.available ? amount : null, formatter, masked);
          const weight = value.available && allocationBase > 0 && (!value.missingPrices || value.currentValue > 0)
            ? value.currentValue / allocationBase : null;
          const gain = value.available && !value.missingPrices && !value.incomplete
            ? value.currentValue + value.currentCash - value.currentInvested : null;
          return <article className="glass-card metric-card asset-return-card" key={asset}>
            <h2 className="metric-label">{value.label}</h2>
            <dl className="asset-balance asset-funding">
              <div><dt title={netCapitalHint}>เงินลงทุนสุทธิ</dt><dd>{show(value.currentInvested, summaryBaht)}</dd></div>
              <div><dt>ยอดซื้อสะสม</dt><dd>{show(value.buyCost, summaryBaht)}</dd></div>
            </dl>
            <div className="asset-return-metrics">
              <div className="asset-return-kpi">
                <span>กำไร/ขาดทุนเทียบเงินลงทุนสุทธิ (THB)</span>
                <div className={`asset-return-figures ${returnColor(gain)}`}>
                  <strong className="asset-return-rate">{format(gain !== null && value.currentInvested > 0 ? gain / value.currentInvested : null, pct)}</strong>
                  <span>{show(gain, summaryBaht)}</span>
                </div>
              </div>
              {asset === 'gold' && showGoldQuote && (
                <div className="asset-return-kpi">
                  <span>ผลตอบแทนจากราคาทอง (USD/oz)</span>
                  <strong className={`asset-return-rate asset-return-rate-secondary ${returnColor(value.priceReturn)}`}>{format(value.priceReturn, pct)}</strong>
                </div>
              )}
            </div>
            {asset === 'gold' && showGoldQuote && (
              <dl className="asset-return-details">
                  <div>
                    <dt>Gold Spot</dt>
                    <dd className="asset-quote">
                      {show(value.spotPrice, usd)}/oz
                      {value.spotSource && <small>{value.spotSource}{value.spotUpdatedAt && ` · ${quoteTime.format(new Date(value.spotUpdatedAt))}`}</small>}
                    </dd>
                  </div>
                  <div><dt>ราคาซื้อเฉลี่ย</dt><dd>{show(value.averagePrice, usd)}/oz</dd></div>
              </dl>
            )}
            {value.missingPrices > 0 && <p className="asset-return-note">ขาดราคา {value.missingPrices} สินทรัพย์</p>}
            {value.incomplete && <p className="asset-return-note">มีรายการที่ยังคำนวณไม่ได้</p>}
            <dl className="asset-balance asset-balance-bottom">
              <dt>มูลค่าที่ถือ</dt>
              <dd>{show(value.missingPrices && value.currentValue === 0 ? null : value.currentValue, summaryBaht)}</dd>
              {allocationBase !== null && <><dt>สัดส่วนพอร์ต</dt><dd className="asset-allocation-weight">{format(weight, allocationPct)}</dd></>}
            </dl>
          </article>;
        })}
      </div>
      {showGoldQuote && <p className="asset-return-note">กราฟทองย้อนหลังใช้ Gold Futures (GC=F) เป็นราคาอ้างอิง</p>}
    </section>
  );
}

export default function AssetPortfolio({ asset, portfolio, transactions, masked }) {
  const { skipped } = portfolio;
  const { label, unit, currency } = assetPortfolios[asset];
  const transactionById = new Map(transactions.map(trade => [trade.id, trade]));
  const trades = portfolio.trades.map(trade => {
    const transaction = transactionById.get(trade.id);
    return { ...trade, units: transaction?.shares ?? trade.units, amount: transaction?.amount };
  });
  const summary = summarizeAssetTrades(trades);
  const metrics = [
    [`จำนวนสุทธิ (${unit})`, summary.units, quantityFormat],
    [`ต้นทุนซื้อเฉลี่ยต่อ${asset === 'gold' ? unit : 'หน่วย'}`, summary.averageBuyPrice, baht],
  ];

  return (
    <section className="glass-card" aria-labelledby="asset-portfolio-title">
      <h2 id="asset-portfolio-title">รายการ{label}</h2>
      <div className="gmail-import-controls">
        <a className="btn btn-secondary" href={ASSET_SHEET_URL} target="_blank" rel="noreferrer">เปิดชีต BTC_GOLD</a>
      </div>
      {asset === 'gold' && <p className="card-subtitle">ราคาทองต่อทรอยออนซ์มาจากคอลัมน์ E และยอดซื้อเงินบาทจากคอลัมน์ F รายการที่คำนวณจำนวนจากยอดบาทจะถูกแปลงเป็นทรอยออนซ์ด้วยเรตย้อนหลัง</p>}
      {skipped > 0 && <p role="status">ข้าม {skipped} รายการที่มีวันที่ จำนวน ราคา หรือประเภทรายการไม่ถูกต้อง</p>}
      {trades.length === 0 && <p role="status">ยังไม่มีรายการที่คำนวณได้สำหรับพอร์ตนี้</p>}
      {trades.length > 0 && (
        <>
          <div className="metrics-grid">
            {metrics.map(([label, value, formatter]) => (
              <div className="glass-card metric-card" key={label}>
                <span className="metric-label">{label}</span>
                <span className="metric-value">{format(value, formatter, masked && formatter !== quantityFormat)}</span>
              </div>
            ))}
          </div>
          <h2 className="card-title">รายการซื้อขาย · {trades.length} รายการ</h2>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th scope="col">วันที่</th><th scope="col">ประเภท</th><th scope="col">จำนวน</th><th scope="col">ราคาต่อหน่วย ({asset === 'gold' ? 'USD/oz' : 'THB'})</th><th scope="col">ยอดรายการ (THB)</th></tr></thead>
              <tbody>
                {[...trades].reverse().map(trade => (
                  <tr key={trade.id}>
                    <td>{trade.date || '–'}</td>
                    <td>{trade.side === 'sell' ? 'ขาย' : 'ซื้อ'}</td>
                    <td>{format(trade.units, quantityFormat)}</td>
                    <td>{format(trade.unitPrice, currency === 'USD' ? usd : baht, masked)}</td>
                    <td>{format(trade.amount, baht, masked)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
