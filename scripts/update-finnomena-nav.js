import { writeFile } from 'node:fs/promises';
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

if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) {
  const ids = ['K-ESGSI-ThaiESG', 'TDSThaiESG-D'].map(symbol => getFundNavSource(symbol).id);
  const results = await Promise.all(ids.map(async id => [id, await fetchFinnomenaNav(id)]));
  const entries = results.map(([id, navs]) => `  "${id}": [\n    ${navs.map(row => JSON.stringify(row)).join(',\n    ')}\n  ]`);
  await writeFile(new URL('../data/finnomena-nav.json', import.meta.url), `{\n${entries.join(',\n')}\n}\n`);
  for (const [id, navs] of results) console.log(id, navs.at(-1));
}
