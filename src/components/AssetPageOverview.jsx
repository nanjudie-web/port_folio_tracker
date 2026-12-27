import { Fragment, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import StockValuation from './StockValuation';
import { heldPositionSummary } from '../utils/heldPosition';
import { assetPortfolios } from '../utils/assetPortfolios';

const baht = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const pct = new Intl.NumberFormat('th-TH', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const units = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 10 });
const tone = value => value > 0 ? 'change-up' : value < 0 ? 'change-down' : '';
const sign = value => value < 0 ? '−' : '+';

export default function AssetPageOverview({ category, asset, holdings, incomplete, missingSymbols, masked, marketQuotes, renderNavEditor }) {
  const [expanded, setExpanded] = useState(null);
  const summary = heldPositionSummary(holdings, incomplete);
  const priceDisplay = (value, signed = false, formatter = baht) =>
    !Number.isFinite(value) ? '—' : masked ? '••••••' : `${signed ? sign(value) : ''}${formatter.format(signed ? Math.abs(value) : value)}`;
  const percentDisplay = value => `${sign(value)}${pct.format(Math.abs(value))}`;
  const gainDisplay = ({ gain, rate }) => gain === null ? '—'
    : <>{priceDisplay(gain, true)} <small>({percentDisplay(rate)})</small></>;
  const alternative = assetPortfolios[asset];
  const holding = alternative ? holdings.find(row => row.symbol === alternative.symbol) : null;
  const marketQuote = holding && marketQuotes?.[holding.symbol];
  const spot = asset === 'gold' && marketQuote?.latestPrice > 0 ? marketQuote.latestPrice : null;

  return <>
    <section className="glass-card asset-page-hero" aria-label={`สรุปกำไรขาดทุน ${category}`}>
      <h2>กำไร/ขาดทุนที่ยังไม่รับรู้</h2>
      <p className={`asset-page-gain ${tone(summary.gain)}`}>{gainDisplay(summary)}</p>
      {summary.reason && <p className="asset-return-note" role="status">{summary.reason}</p>}
      <dl className="asset-page-values">
        <div><dt>มูลค่าปัจจุบัน</dt><dd>{priceDisplay(summary.value)}</dd></div>
        <div><dt>ต้นทุนที่ยังถือ</dt><dd>{priceDisplay(summary.cost)}</dd></div>
      </dl>
    </section>
    <section className="glass-card asset-page-holdings" aria-label="สินทรัพย์ที่ยังถือ">
      <h2>สินทรัพย์ที่ยังถือ</h2>
      {!holdings.length && <p className="asset-return-note">{summary.reason}</p>}
      {alternative && holding && <dl className="asset-page-values">
        <div><dt>จำนวนที่ถือ</dt><dd>{incomplete ? '—' : units.format(holding.sharesOwned)} {alternative.unit}</dd></div>
        <div><dt>ต้นทุนเฉลี่ยต่อ{alternative.unit}</dt><dd>{priceDisplay(summary.cost !== null ? holding.avgCost : null)}</dd></div>
        <div><dt>ราคาล่าสุดต่อ{alternative.unit}</dt><dd>{priceDisplay(holding.currentPrice > 0 ? holding.currentPrice : null)}
          {spot !== null && <small className="nav-price-hint">{priceDisplay(spot, false, usd)} / oz</small>}
        </dd></div>
      </dl>}
      {!alternative && holdings.length > 0 && <table className="asset-page-table">
        <thead><tr><th scope="col">ชื่อสินทรัพย์</th><th scope="col">มูลค่าปัจจุบัน</th><th scope="col">กำไร/ขาดทุน</th></tr></thead>
        <tbody>{holdings.map(row => {
          const rowSummary = heldPositionSummary([row], missingSymbols?.has(row.symbol));
          const quote = marketQuotes?.[row.symbol];
          const name = quote?.name && quote.name !== row.symbol ? quote.name : null;
          const open = expanded === row.symbol;
          return <Fragment key={row.symbol}>
            <tr>
              <th scope="row"><button type="button" className="asset-page-item" aria-expanded={open} onClick={() => setExpanded(open ? null : row.symbol)}>
                <ChevronDown size={15} aria-hidden="true" /><span>{row.symbol}{name && <small>{name}</small>}</span>
              </button></th>
              <td>{priceDisplay(rowSummary.value)}</td>
              <td className={tone(rowSummary.gain)}>{gainDisplay(rowSummary)}{rowSummary.reason && <small className="nav-price-hint">{rowSummary.reason}</small>}</td>
            </tr>
            {open && <tr className="asset-page-item-details"><td colSpan={3}>
              <dl className="asset-page-values">
                <div><dt>จำนวนหน่วย</dt><dd>{rowSummary.cost === null && missingSymbols?.has(row.symbol) ? '—' : units.format(row.sharesOwned)}</dd></div>
                <div><dt>ต้นทุนเฉลี่ยต่อหน่วย</dt><dd>{priceDisplay(rowSummary.cost !== null ? row.avgCost : null)}</dd></div>
                {category === 'หุ้น' && <div><dt>Fair Value</dt><dd><StockValuation symbol={row.symbol} quote={quote} masked={masked} /></dd></div>}
              </dl>
              {renderNavEditor?.(row.symbol)}
            </td></tr>}
          </Fragment>;
        })}</tbody>
      </table>}
    </section>
  </>;
}
