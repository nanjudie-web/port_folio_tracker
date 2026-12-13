export const wealthxFundIds = Object.freeze({
  'TLWORLD-X': '698e5ce55d9f2e59fd0138e8',
  'TLSEMICON-UH': '69043c605d9f2e59fd9a4c78',
  TLDRAM: '6a7edeee7744a2bbd0bd2509',
});

export async function fetchWealthxNav(symbol) {
  const query = new URLSearchParams({ symbol });
  const response = await fetch(`/api/fund-nav?${query}`, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw new Error(`WealthX NAV returned HTTP ${response.status}`);
  return response.json();
}
