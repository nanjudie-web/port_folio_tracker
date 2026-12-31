const wealthxFundIds = Object.freeze({
  'TLWORLD-X': '698e5ce55d9f2e59fd0138e8',
  'TLSEMICON-UH': '69043c605d9f2e59fd9a4c78',
  TLDRAM: '6a7edeee7744a2bbd0bd2509',
});

const finnomenaFundIds = Object.freeze({
  'K-ESGSI-THAIESG': 'F00001M4QH',
  'K-ESGI-THAIESG': 'F00001M4QH',
  'TDSTHAIESG-D': 'F00001OMCI',
});

export function getFundNavSource(symbol) {
  const code = symbol?.toUpperCase();
  if (code === 'KKP US500-UH-E') return { name: 'KKPAM', id: code };
  if (Object.hasOwn(finnomenaFundIds, code)) return { name: 'Finnomena', id: finnomenaFundIds[code] };
  if (Object.hasOwn(wealthxFundIds, code)) return { name: 'WealthX', id: wealthxFundIds[code] };
  return null;
}

export async function fetchFundNav(symbol) {
  const query = new URLSearchParams({ symbol });
  const response = await fetch(`/api/fund-nav?${query}`, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw new Error(`Fund NAV returned HTTP ${response.status}`);
  return response.json();
}
