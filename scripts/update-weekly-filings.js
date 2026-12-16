import { readFile, writeFile } from 'node:fs/promises';
import { fetchSecFiling } from '../api/stock-filings.js';
import { valuationSnapshots } from '../src/utils/stockValuationData.js';

const destination = new URL('../data/weekly-filings.json', import.meta.url);
const current = JSON.parse(await readFile(destination, 'utf8'));
let available = 0;
let updated = 0;

for (const symbol of Object.keys(valuationSnapshots)) {
  if (symbol === 'TSM' || symbol.endsWith('.BK')) continue;
  try {
    const next = await fetchSecFiling(symbol);
    const previous = current[symbol];
    if (!next) {
      console.log(`${symbol}: no comparable filing`);
      continue;
    }
    available += 1;
    if (previous && (previous.periodEnd > next.periodEnd ||
      (previous.periodEnd === next.periodEnd && previous.shares === next.shares &&
        previous.shareBasis === next.shareBasis && JSON.stringify(previous.values) === JSON.stringify(next.values)))) continue;
    current[symbol] = next;
    updated += 1;
    console.log(`${symbol}: updated through ${next.periodEnd}`);
  } catch {
    console.log(`${symbol}: SEC unavailable; kept prior value`);
  }
}

if (!available) throw new Error('SEC returned no usable filings. The saved dataset was left intact.');
if (updated) await writeFile(destination, JSON.stringify(current, null, 2) + '\n', 'utf8');
console.log(`Retrieved ${available} comparable filings and updated ${updated} stocks.`);
