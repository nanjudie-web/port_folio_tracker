import { readFile, writeFile } from 'node:fs/promises';
import { argv } from 'node:process';
import { pathToFileURL } from 'node:url';
import { getFundNavSource } from '../src/utils/wealthxNav.js';

export async function fetchFinnomenaNav(id, timeout = 15000) {
  const url = `https://www.finnomena.com/fn3/api/fund/v2/public/funds/${id}/nav/q?range=MAX`;
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`Finnomena returned HTTP ${response.status}`);
  const { status, data } = await response.json();
  if (status !== true || data?.fund_id !== id || !Array.isArray(data.navs)) {
    throw new Error(`Invalid Finnomena response for ${id}`);
  }
  const navs = data.navs
    .filter(({ date, value }) => Number.isFinite(Date.parse(date)) && Number.isFinite(value) && value > 0)
    .map(({ date, value }) => [date.slice(0, 10), value]);
  if (!navs.length) throw new Error(`Finnomena returned no NAV history for ${id}`);
  return navs;
}

export async function fetchSettradeNav(symbol) {
  const code = symbol.toUpperCase();
  const url = `https://www.settrade.com/th/mutualfund/quote/${code}/overview`;
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Settrade returned HTTP ${response.status} for ${symbol}`);
  const html = await response.text();
  const nuxt = html.match(/window\.__NUXT__=\(function\(([^)]+)\)\{([\s\S]+?)<\/script>/);
  const body = nuxt?.[2];
  const fields = body?.match(/fundInfo:\{symbol:([\w$]+),name:[\s\S]{0,1000}?navPerUnit:([\w$]+),date:([\w$]+)/);
  if (!fields) throw new Error(`Missing Settrade NAV data for ${symbol}`);
  const argumentsText = body.slice(body.lastIndexOf('}(') + 2).replace(/\)\);\s*$/, '');
  // Decode Nuxt's serialized arguments as data without running page scripts.
  const terms = argumentsText.replace(/"(?:[^"\\]|\\.)*"|\bvoid 0\b/g, token => token === 'void 0' ? 'null' : token);
  let values;
  try {
    values = JSON.parse(`[${terms}]`);
  } catch {
    throw new Error(`Invalid Settrade page data for ${symbol}`);
  }
  const lookup = new Map(nuxt[1].split(',').map((parameter, index) => [parameter, values[index]]));
  const [returnedCode, nav, date] = fields.slice(1).map(field => lookup.get(field));
  if (returnedCode?.toUpperCase() !== code || !Number.isFinite(nav) || nav <= 0 || !Number.isFinite(Date.parse(date))) {
    throw new Error(`Invalid Settrade NAV for ${symbol}`);
  }
  return [date.slice(0, 10), nav, 'Settrade'];
}

async function refreshFund(symbol, saved) {
  const { id } = getFundNavSource(symbol);
  const history = new Map((saved[id] ?? []).map(row => [row[0], row]));
  try {
    for (const row of await fetchFinnomenaNav(id)) history.set(row[0], row);
  } catch (error) {
    console.log(error.message);
    const row = await fetchSettradeNav(symbol);
    if (!history.has(row[0])) history.set(row[0], row);
  }
  return [id, [...history.values()].sort(([left], [right]) => left.localeCompare(right))];
}

if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) {
  const path = new URL('../data/finnomena-nav.json', import.meta.url);
  const saved = JSON.parse(await readFile(path, 'utf8'));
  const results = await Promise.all(['K-ESGSI-ThaiESG', 'TDSThaiESG-D'].map(symbol => refreshFund(symbol, saved)));
  const entries = results.map(([id, navs]) => `  "${id}": [\n    ${navs.map(row => JSON.stringify(row)).join(',\n    ')}\n  ]`);
  await writeFile(path, `{\n${entries.join(',\n')}\n}\n`);
  for (const [id, navs] of results) console.log(id, navs.at(-1));
}
