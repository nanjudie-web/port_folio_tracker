import { env } from 'node:process';
import { valuationSnapshots } from '../src/utils/stockValuationData.js';

const day = 86_400_000;
const supported = symbol => Object.hasOwn(valuationSnapshots, symbol) && symbol !== 'TSM' && !symbol.endsWith('.BK');
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date));
const duration = (start, end) => (Date.parse(end) - Date.parse(start)) / day;
const fields = {
  earnings: ['NetIncomeLossAvailableToCommonStockholdersBasic', 'NetIncomeLoss', 'ProfitLoss'],
  sales: ['RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet', 'Revenues'],
  operatingCash: ['NetCashProvidedByUsedInOperatingActivities'],
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment'],
  equity: ['StockholdersEquity'],
};

function rowsFor(taxonomy, tags, unit, asOf) {
  return tags.map(tag => (taxonomy?.[tag]?.units?.[unit] ?? []).filter(row =>
    Number.isFinite(row.val) && validDate(row.end) && validDate(row.filed) &&
    row.filed <= asOf && row.end <= row.filed && /^10-[KQ](\/A)?$/.test(row.form)
  ).sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed)));
}

// Roll the latest fiscal year forward with the new YTD period, removing the comparable prior YTD.
function trailingValue(rows, periodEnd, annualEnd) {
  const fiscalYear = rows.find(row => row.end === annualEnd && row.form.startsWith('10-K') &&
    duration(row.start, row.end) >= 330 && duration(row.start, row.end) <= 400);
  if (!fiscalYear) return undefined;
  if (periodEnd === annualEnd) return fiscalYear.val;
  for (const current of rows) {
    if (current.end !== periodEnd || !current.form.startsWith('10-Q') ||
      duration(annualEnd, current.start) < 0 || duration(annualEnd, current.start) > 7) continue;
    const prior = rows.find(row => duration(fiscalYear.start, row.start) >= 0 &&
      duration(fiscalYear.start, row.start) <= 7 &&
      duration(row.end, current.end) >= 350 && duration(row.end, current.end) <= 380 &&
      Math.abs(duration(row.start, row.end) - duration(current.start, current.end)) <= 7);
    if (prior) return fiscalYear.val + current.val - prior.val;
  }
}

export function extractFilingValuation(payload, asOf = new Date().toISOString().slice(0, 10)) {
  const gaap = payload?.facts?.['us-gaap'];
  const [covers] = rowsFor(payload?.facts?.dei, ['EntityCommonStockSharesOutstanding'], 'shares', asOf);
  const [diluted] = rowsFor(gaap, ['WeightedAverageNumberOfDilutedSharesOutstanding'], 'shares', asOf);
  // Prefer the cover-page count for a company-wide tag. Older/other filings are not mixed into the period.
  const statements = Object.fromEntries(Object.entries(fields).map(([name, tags]) => [name, rowsFor(gaap, tags, 'USD', asOf)]));
  const all = Object.values(statements).flat(2);
  const annualEnds = [...new Set(all.filter(row => row.form.startsWith('10-K') &&
    duration(row.start, row.end) >= 330 && duration(row.start, row.end) <= 400).map(row => row.end))].sort().reverse();
  const periodEnds = [...new Set(all.map(row => row.end))].sort().reverse();
  for (const periodEnd of periodEnds) {
    const annualEnd = annualEnds.find(end => end <= periodEnd);
    if (!annualEnd || duration(annualEnd, periodEnd) > 300 || duration(periodEnd, asOf) > 550) continue;
    const reportedShares = covers.find(row => duration(periodEnd, row.end) >= 0 &&
      duration(periodEnd, row.end) <= 90 && row.val > 0);
    const weightedShares = diluted.find(row => row.end === periodEnd && row.val > 0);
    const shares = reportedShares ?? weightedShares;
    if (!shares) continue;
    const fieldsAtPeriod = name => statements[name].map(rows => trailingValue(rows, periodEnd, annualEnd)).find(Number.isFinite);
    const operating = fieldsAtPeriod('operatingCash');
    const capex = fieldsAtPeriod('capex');
    const values = {
      earnings: fieldsAtPeriod('earnings'),
      sales: fieldsAtPeriod('sales'),
      freeCashFlow: Number.isFinite(operating) && Number.isFinite(capex) && capex >= 0 ? operating - capex : undefined,
      equity: statements.equity[0].find(row => row.end === periodEnd && !row.start)?.val,
    };
    if (!Object.values(values).some(value => value > 0)) continue;
    return { periodEnd, shares: shares.val, shareBasis: reportedShares ? 'outstanding' : 'diluted-average', values };
  }
  return null;
}

let tickerDirectory;
let weeklySnapshot;
let nextSecRequest = 0;
const cache = new Map();
const pending = new Map();

async function readSec(url) {
  const now = Date.now();
  const requestAt = Math.max(now, nextSecRequest);
  nextSecRequest = requestAt + 150;
  if (requestAt > now) await new Promise(resolve => setTimeout(resolve, requestAt - now));
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': env.SEC_EDGAR_USER_AGENT || 'PortfolioTracker/1.0 (+https://portfoliotracker-sigma.vercel.app/)',
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('SEC filing service unavailable');
  return response.json();
}

async function getTickers() {
  if (!tickerDirectory || tickerDirectory.expires <= Date.now()) {
    const entry = {
      expires: Date.now() + day,
      data: readSec('https://www.sec.gov/files/company_tickers.json')
        .then(rows => new Map(Object.values(rows).map(row => [row.ticker, row.cik_str])))
        .catch(error => {
          if (tickerDirectory === entry) tickerDirectory = undefined;
          throw error;
        }),
    };
    tickerDirectory = entry;
  }
  return tickerDirectory.data;
}

export async function fetchSecFiling(symbol) {
  if (!supported(symbol)) return null;
  const cik = (await getTickers()).get(symbol);
  if (!Number.isInteger(cik)) return null;
  const facts = await readSec(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`);
  const result = extractFilingValuation(facts);
  if (!result) return null;
  return { ...result, symbol, retrievedAt: new Date().toISOString(), source: `https://www.sec.gov/edgar/browse/?CIK=${cik}` };
}

function getWeeklySnapshot() {
  if (!weeklySnapshot || weeklySnapshot.expires <= Date.now()) {
    weeklySnapshot = {
      expires: Date.now() + 30 * 60 * 1000,
      data: fetch('https://raw.githubusercontent.com/nanjudie-web/port_folio_tracker/main/data/weekly-filings.json', {
        signal: AbortSignal.timeout(3000),
      }).then(response => response.ok ? response.json() : {}).catch(() => ({})),
    };
  }
  return weeklySnapshot.data;
}

export default async function stockFilings(req, res) {
  const respond = (status, result, seconds = 0) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', seconds ? `public, max-age=0, s-maxage=${seconds}` : 'no-store');
    return res.end(JSON.stringify(result));
  };
  if (req.method !== 'GET') return respond(405, { error: 'Method not allowed' });
  const symbol = new URL(req.url, 'http://localhost').searchParams.get('symbol');
  if (!symbol || !supported(symbol)) return respond(400, { error: 'Unsupported symbol' });
  const previous = cache.get(symbol);
  try {
    if (previous?.expires > Date.now()) return respond(200, previous.data, Math.ceil((previous.expires - Date.now()) / 1000));
    if (!pending.has(symbol)) {
      const refresh = (async () => {
        const weekly = (await getWeeklySnapshot())[symbol];
        const data = weekly?.symbol === symbol && validDate(weekly.periodEnd) ? weekly : await fetchSecFiling(symbol);
        if (!data) return null;
        cache.set(symbol, { data, expires: Date.now() + day });
        return data;
      })().finally(() => pending.delete(symbol));
      pending.set(symbol, refresh);
    }
    const data = await pending.get(symbol);
    if (data) return respond(200, data, day / 1000);
    if (previous) return respond(200, previous.data, 900);
    return respond(404, { error: 'Comparable filings are unavailable' }, 900);
  } catch {
    if (previous) return respond(200, previous.data, 900);
    return respond(503, { error: 'SEC filing service unavailable' });
  }
}
