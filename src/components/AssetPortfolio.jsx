import { ASSET_SHEET_URL, assetPortfolios, summarizeAssetTrades } from '../utils/assetPortfolios';
import { heldReturnLabels, heldUsdScope } from '../utils/fxBreakdown';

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

function ScorecardDetails({ holdings, currentInvested, money, complete }) {
  const { costBasis, realized, unrealized, totalGain, missingPrices } = holdings;
  const hasFullValuation = complete && missingPrices === 0;
  return <details className="scorecard-details" open>
    <summary>รายละเอียดผลตอบแทน</summary>
    <dl className="scorecard-ledger">
      <div><dt>ต้นทุนปัจจุบัน</dt><dd>{money(complete ? costBasis : null)}</dd></div>
      <div><dt title={netCapitalHint}>เงินลงทุนสุทธิ</dt><dd>{money(complete ? currentInvested : null)}</dd></div>
      <div className="scorecard-cumulative">
        <dt>ผลตอบแทนสะสม</dt><dd className={returnColor(hasFullValuation ? totalGain : null)}>{money(hasFullValuation ? totalGain : null)}</dd>
      </div>
      <div><dt>รับรู้แล้ว</dt><dd className={returnColor(complete ? realized : null)}>{money(complete ? realized : null)}</dd></div>
      <div><dt>ยังไม่รับรู้</dt><dd className={returnColor(hasFullValuation ? unrealized : null)}>{money(hasFullValuation ? unrealized : null)}</dd></div>
    </dl>
  </details>;
}

export function PortfolioReturnSummary({ totals, portfolio, masked, valuations, onSelectAsset, currency, thbRate, hasMissingTrades }) {
  const incomplete = hasMissingTrades || Object.values(valuations).some(value => !value.available || value.incomplete);
  const { currentInvested, currentCash, currentValue } = portfolio;
  const gain = incomplete || totals.missingPrices > 0 ? null : currentValue - currentInvested;
  const money = amount => formatSummaryMoney(amount, currency, thbRate, masked);
  return <section className="portfolio-return-summary" aria-label="ผลกำไรขาดทุนแยกตามประเภทสินทรัพย์">
    <article className="glass-card portfolio-total-card">
      <h2>ภาพรวมพอร์ตทั้งหมด</h2>
      <dl className="portfolio-total-metrics">
        <div><dt>มูลค่าพอร์ตรวมเงินสด</dt><dd>{money(currentValue)}</dd></div>
        <div>
          <dt>ผลตอบแทนทั้งพอร์ตเทียบเงินลงทุนสุทธิ</dt>
          <dd className={returnColor(gain)}>
            <strong className="asset-return-rate">{format(gain !== null && currentInvested > 0 ? gain / currentInvested : null, pct)}</strong>
          </dd>
        </div>
      </dl>
      <ScorecardDetails holdings={totals} currentInvested={currentInvested} money={money} complete={!incomplete} />
      <a className="dashboard-detail-link" href="#dashboard-pnl" onClick={() => {
        const detail = document.getElementById('dashboard-pnl');
        if (detail) detail.open = true;
      }}>ดูที่มาของกำไร/ขาดทุน ↓</a>
      {totals.missingPrices > 0 && <p className="asset-return-note">ขาดราคา {totals.missingPrices} สินทรัพย์ · มูลค่าพอร์ตแสดงเฉพาะส่วนที่มีราคา</p>}
      {incomplete && <p className="asset-return-note">ยอดรวมอิงรายการที่อ่านและคำนวณได้แล้ว</p>}
    </article>
    <AssetReturnCards valuations={valuations} masked={masked} allocationBase={totals.currentValue + currentCash}
      onSelectAsset={onSelectAsset} currency={currency} thbRate={thbRate} />
    <p className="asset-return-note">ผลตอบแทนสะสมรวมกำไรขาดทุนที่รับรู้และยังไม่รับรู้ โดยยอดรับรู้รวมปันผลที่บันทึกแล้ว{portfolio.inferredDeposits > 0 && ' · เงินลงทุนสุทธิรวมเงินเข้าที่ประมาณจากธุรกรรม'}</p>
  </section>;
}

function formatSummaryMoney(amount, currency, thbRate, masked) {
  return currency === 'USD'
    ? format(Number.isFinite(amount) && thbRate > 0 ? amount / thbRate : null, usd, masked)
    : format(amount, summaryBaht, masked);
}

export function AssetReturnCards({ valuations, masked, showGoldQuote = false, allocationBase = null, onSelectAsset, currency, thbRate }) {
  const entries = Object.entries(valuations);
  return (
    <section aria-label="กำไรขาดทุนแต่ละประเภทสินทรัพย์">
      <div className={`metrics-grid asset-return-grid ${entries.length === 1 ? 'asset-return-grid-single' : ''}`}>
        {entries.map(([asset, value]) => {
          const show = (amount, formatter) => format(value.available ? amount : null, formatter, masked);
          const money = amount => formatSummaryMoney(value.available ? amount : null, currency, thbRate, masked);
          const weight = value.available && allocationBase > 0 && (!value.missingPrices || value.currentValue > 0)
            ? value.currentValue / allocationBase : null;
          const gain = value.available && !value.missingPrices && !value.incomplete
            ? value.currentValue + value.currentCash - value.currentInvested : null;
          const usesHeldReturn = Object.hasOwn(value, 'heldReturn');
          const rate = usesHeldReturn ? value.heldReturn : gain !== null && value.currentInvested > 0 ? gain / value.currentInvested : null;
          return <article className={`glass-card metric-card asset-return-card${onSelectAsset ? ' asset-scorecard' : ''}`} key={asset}>
            <h2 className="metric-label">{onSelectAsset
              ? <button type="button" className="dashboard-detail-link" onClick={() => onSelectAsset(asset)}>{value.label} ›</button>
              : value.label}</h2>
            <dl className="asset-balance asset-balance-bottom">
              <dt>มูลค่าที่ถือ</dt>
              <dd>{money(value.missingPrices && value.currentValue === 0 ? null : value.currentValue)}</dd>
              {allocationBase !== null && <><dt>สัดส่วนพอร์ต</dt><dd className="asset-allocation-weight">{format(weight, allocationPct)}</dd></>}
            </dl>
            <div className="asset-return-metrics">
              <div className="asset-return-kpi">
                <span>{usesHeldReturn ? heldReturnLabels('หุ้น')[1] : 'กำไร/ขาดทุนเทียบเงินลงทุนสุทธิ'}</span>
                <div className={`asset-return-figures ${returnColor(rate)}`}>
                  <strong className="asset-return-rate">{format(rate, pct)}</strong>
                  {!usesHeldReturn && !onSelectAsset && <span>{money(gain)}</span>}
                </div>
                {usesHeldReturn && <small className="asset-return-note">{heldUsdScope}</small>}
              </div>
              {asset === 'gold' && showGoldQuote && (
                <div className="asset-return-kpi">
                  <span>ผลตอบแทนจากราคาทอง (USD/oz)</span>
                  <strong className={`asset-return-rate asset-return-rate-secondary ${returnColor(value.priceReturn)}`}>{format(value.priceReturn, pct)}</strong>
                </div>
              )}
            </div>
            {onSelectAsset && <ScorecardDetails holdings={value} currentInvested={value.currentInvested} money={money}
              complete={value.available && !value.incomplete} />}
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
