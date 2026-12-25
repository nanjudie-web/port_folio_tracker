import { useEffect, useState } from 'react';
import { filingValuation, loadFiling, readFiling } from '../utils/filingValuation';
import { valuationSnapshotDate, valuationSnapshots } from '../utils/stockValuationData';

const dateFormat = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium', timeZone: 'Asia/Bangkok',
});
const snapshotDate = dateFormat.format(new Date(valuationSnapshotDate));

export function StockMarketPrice({ symbol, quote, masked }) {
  if (masked) return '••••••';
  const hasQuote = Number.isFinite(quote?.latestPrice) && quote.latestPrice > 0 && ['USD', 'THB'].includes(quote.currency);
  const snapshot = Object.hasOwn(valuationSnapshots, symbol) ? valuationSnapshots[symbol] : null;
  const price = hasQuote ? quote.latestPrice : snapshot?.price;
  if (price === undefined) return '—';

  const currency = hasQuote ? quote.currency : symbol.endsWith('.BK') ? 'THB' : 'USD';
  return <>
    {new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(price)}
    {!hasQuote && <small className="nav-price-hint">ราคาอ้างอิง · {snapshot.priceDate ?? valuationSnapshotDate}</small>}
    {hasQuote && quote.fromCache && <small className="nav-price-hint">ราคาที่บันทึกไว้ · {quote.latestQuoteDate}</small>}
  </>;
}

export default function StockValuation({ symbol, masked, quote }) {
  const [filing, setFiling] = useState(() => readFiling(symbol));
  useEffect(() => {
    let active = true;
    loadFiling(symbol).then(result => {
      if (active) setFiling(result);
    });
    return () => { active = false; };
  }, [symbol]);

  const valuation = filingValuation(symbol, filing, quote);
  if (!valuation) return <span>Insufficient Data</span>;

  const { price, priceDate, hasQuote, center, low, high, status, models, currency, multiplesSource,
    fairBand, statement } = valuation;
  const tone = status === 'Undervalued' ? 'under' : status === 'Overvalued' ? 'over' : 'fair';
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  const money = value => masked ? '••••••' : formatter.format(value);
  const spread = high - low;
  const marker = Math.min(98, Math.max(2, (price - low + spread) / (3 * spread) * 100));
  const referenceDate = priceDate && Number.isFinite(Date.parse(priceDate))
    ? dateFormat.format(new Date(priceDate)) : hasQuote ? null : snapshotDate;

  return <details className="stock-valuation">
    <summary aria-label={`${symbol} · Fair Value ${money(center)} · ${status}`}>
      <span className="stock-valuation-badge" data-tone={tone}>
        <strong>{money(center)}</strong>
        <span>{status}</span>
        {!statement && <small>แบบจำลองย้อนหลัง</small>}
        <span className="stock-valuation-scale" aria-hidden="true"
          style={{ '--valuation-price': `${marker}%` }}><span /></span>
      </span>
    </summary>
    <dl className="stock-valuation-results">
      <div><dt>{hasQuote ? 'ราคาตลาด' : 'ราคาอ้างอิง'}</dt><dd>{money(price)}</dd>
        {referenceDate && <small>{referenceDate}</small>}
      </div>
      <div><dt>กรอบ Fair (±{fairBand * 100}%)</dt><dd>{money(low)} – {money(high)}</dd></div>
    </dl>
    <p className="card-subtitle">ตัวคูณย้อนหลังตรวจล่าสุด {snapshotDate}</p>
    {statement
      ? <p className="card-subtitle">งบสิ้นสุด {dateFormat.format(new Date(statement.periodEnd))} ·
        {statement.shareBasis === 'outstanding' ? ' ใช้จำนวนหุ้นที่รายงาน' : ' ใช้จำนวนหุ้นถัวเฉลี่ยปรับลด'}
      </p>
      : <p className="card-subtitle">ใช้ค่าประเมินย้อนหลัง ณ {snapshotDate} ระหว่างที่ข้อมูลจากงบยังไม่พร้อม</p>}
    <ul className="stock-valuation-models">
      {models.map(model => <li key={model.name}>
        {statement
          ? `${model.name} · ${money(model.perShare)} ต่อหุ้น × ${model.historicalMedian.toFixed(2)}`
          : `${model.name} ${model.current}× / อดีต ${model.historicalMedian.toFixed(2)}×`} · {money(model.estimate)}
      </li>)}
    </ul>
    {models.length === 1 && <p className="card-subtitle">ข้อมูลรองรับการประเมินด้วยตัวคูณเดียว</p>}
    {statement && <p><a href={statement.source} target="_blank" rel="noreferrer">งบ SEC EDGAR</a></p>}
    <a href={multiplesSource} target="_blank" rel="noreferrer">Stock Analysis · ตัวคูณย้อนหลัง</a>
  </details>;
}
