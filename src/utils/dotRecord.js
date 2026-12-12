export const DOT_ID = '1OnOTW1uPyljM6iIaLC-G6F4hHWWRMI7_vARqsI2VVvU';
const DOT_GID = '1673455004';
export const DOT_URL = `https://docs.google.com/spreadsheets/d/${DOT_ID}/edit?gid=${DOT_GID}#gid=${DOT_GID}`;

export function toPortfolioTransaction(trade, thbRate) {
  const type = { ซื้อ: 'BUY', ขาย: 'SELL' }[trade.side];
  if (!type || !trade.date || trade.units <= 0 || !['USD', 'THB'].includes(trade.currency)) return null;
  const rate = trade.fx > 0 ? trade.fx : thbRate;
  const amount = trade.netThb !== null && type === 'BUY'
    ? Math.abs(trade.netThb)
    : Math.abs(trade.confirmedNet ?? 0) * (trade.currency === 'USD' ? rate : 1);
  if (!(amount > 0)) return null;
  const symbol = trade.currency === 'THB' && trade.assetClass === 'หุ้น'
    ? `${trade.symbol}.BK` : trade.symbol;
  const amountUsd = trade.currency === 'USD' && Number.isFinite(trade.confirmedNet)
    ? Math.abs(trade.confirmedNet) : null;
  return { id: trade.id, date: trade.date, type, symbol, shares: trade.units, amount, amountUsd, assetClass: trade.assetClass };
}

export function sheetDate(value) {
  if (Number.isFinite(value)) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  }
  const parts = /^Date\((\d+),(\d+),(\d+)\)$/.exec(value);
  return parts ? new Date(Date.UTC(Number(parts[1]), Number(parts[2]), Number(parts[3]))).toISOString().slice(0, 10) : null;
}

export function parseDotRecord([headers = [], ...rows]) {
  const columns = [
    'รหัสรายการ', 'วันที่ซื้อขาย / NAV', 'วันที่อ้างอิงจากชื่อไฟล์', 'ประเภทสินทรัพย์',
    'Ticker / รหัสกองทุน', 'รายการ', 'สกุลเงิน', 'จำนวนหน่วยหลังแตกพาร์',
    'ยอดซื้อสุทธิ (บาท)', 'ยอดสุทธิตามใบยืนยัน', 'สถานะตรวจสอบ', 'FX (บาทต่อ USD)',
  ].map(name => {
    const index = headers.indexOf(name);
    if (index < 0) throw new Error(`ไม่พบคอลัมน์ ${name}`);
    return index;
  });
  const byId = new Map();
  let duplicates = 0;
  for (const row of rows) {
    const [rawId, tradeDate, referenceDate, assetClass, symbol, side, currency, units, netThb, confirmedNet, status, fx] =
      columns.map(index => row[index]);
    const id = String(rawId ?? '').trim();
    if (!id && !symbol && !side) continue;
    if (!id || !symbol || !side || !Number.isFinite(units)) throw new Error('พบแถวที่รหัสหรือข้อมูลรายการไม่ครบ');
    const date = sheetDate(tradeDate || referenceDate);
    const tx = {
      id, date, dateFromReference: !tradeDate && Boolean(referenceDate), assetClass, symbol, side, currency, units,
      netThb: Number.isFinite(netThb) ? netThb : null,
      confirmedNet: Number.isFinite(confirmedNet) ? confirmedNet : null,
      status, fx,
    };
    if (byId.has(id)) {
      if (JSON.stringify(byId.get(id)) !== JSON.stringify(tx)) throw new Error(`ข้อมูลขัดกันสำหรับรหัส ${id}`);
      duplicates++;
    } else {
      byId.set(id, tx);
    }
  }
  const trades = [...byId.values()];
  if (!trades.length) throw new Error('ไม่พบรายการใน Dot record');
  const withNetThb = trades.filter(tx => tx.netThb !== null);
  const netThbTotal = withNetThb.reduce((total, tx) => total + Math.round(tx.netThb * 100), 0) / 100;
  return { trades, duplicates, netThbCount: withNetThb.length, netThbTotal };
}

export async function fetchDotRecord({ signal } = {}) {
  const params = new URLSearchParams({
    tqx: 'out:json',
    gid: DOT_GID,
    headers: '1',
    tq: 'select A,D,E,F,G,M,Q,R,S,U,W,Y',
    cacheBust: String(Date.now()),
  });
  const response = await fetch(
    `https://docs.google.com/spreadsheets/d/${DOT_ID}/gviz/tq?${params}`,
    { cache: 'no-store', credentials: 'omit', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000) },
  );
  if (!response.ok) throw new Error(`อ่าน Dot record ไม่สำเร็จ (HTTP ${response.status})`);
  const payload = (await response.text()).trim().match(/^(?:\/\*O_o\*\/\s*)?google\.visualization\.Query\.setResponse\(([\s\S]+)\);$/);
  if (!payload) throw new Error('Google ไม่ได้ส่งข้อมูล Dot record กลับมา กรุณาตรวจสอบสิทธิ์อ่านของลิงก์');
  const data = JSON.parse(payload[1]);
  if (data.status !== 'ok' || !data.table) throw new Error('Google ส่งข้อมูล Dot record กลับมาไม่สำเร็จ');
  const { cols, rows } = data.table;
  const headers = cols.map(col => col.label);
  return parseDotRecord([headers, ...rows.map(row => cols.map((_, index) => row.c?.[index]?.v ?? null))]);
}
