// Classification of individual holdings. Fund holdings are not expanded here.
const profiles = {
  AMZN: ['Consumer Discretionary', 'Broadline Retail', 'United States'],
  NVDA: ['Technology', 'Semiconductors', 'United States'],
  LLY: ['Healthcare', 'Pharmaceuticals', 'United States'],
  RKLB: ['Industrials', 'Aerospace & Defense', 'United States'],
  SOFI: ['Financials', 'Consumer Finance', 'United States'],
  GOOGL: ['Communication Services', 'Interactive Media', 'United States'],
  IONQ: ['Technology', 'Quantum Computing', 'United States'],
  CRWD: ['Technology', 'Cybersecurity', 'United States'],
  PLTR: ['Technology', 'Application Software', 'United States'],
  CEG: ['Utilities', 'Electric Utilities', 'United States'],
  JPM: ['Financials', 'Banks', 'United States'],
  FICO: ['Technology', 'Application Software', 'United States'],
  COST: ['Consumer Staples', 'Staples Retail', 'United States'],
  AXON: ['Industrials', 'Public Safety Equipment', 'United States'],
  HIMS: ['Healthcare', 'Health Services', 'United States'],
  NFLX: ['Communication Services', 'Entertainment', 'United States'],
  META: ['Communication Services', 'Interactive Media', 'United States'],
  UBER: ['Industrials', 'Ground Transportation', 'United States'],
  TSM: ['Technology', 'Semiconductors', 'Taiwan'],
  MU: ['Technology', 'Semiconductors', 'United States'],
  'SCB.BK': ['Financials', 'Banks', 'Thailand'],
};

export const groupOptions = ['Sector', 'Industry', 'Country', 'Region', 'Asset Type'];

export function allocationGroup(symbol, assetType, group) {
  if (symbol === 'เงินสด') return symbol;
  if (group === 'Asset Type') return assetType || 'ไม่ระบุประเภท';
  if (assetType === 'ETF' || assetType === 'กองทุน') return 'กองทุน / ETF';
  const [sector, industry, country] = profiles[symbol] ?? [];
  if (group === 'Sector') return sector ?? 'ไม่ระบุ Sector';
  if (group === 'Industry') return industry ?? 'ไม่ระบุ Industry';
  if (group === 'Country') return country ?? 'ไม่ระบุประเทศ';
  return country === 'United States' ? 'North America' : country ? 'Asia' : 'ไม่ระบุภูมิภาค';
}
