export function heldPositionSummary(holdings, incomplete = false) {
  const open = holdings.filter(holding => holding.sharesOwned > 0);
  const reason = incomplete ? 'ข้อมูลธุรกรรมหรือต้นทุนยังไม่ครบ' : null;
  if (!open.length) {
    return { value: incomplete ? null : 0, cost: incomplete ? null : 0, gain: null, rate: null,
      reason: reason ?? 'ไม่มีสินทรัพย์ที่ยังถืออยู่' };
  }
  const priced = open.every(holding => Number.isFinite(holding.currentValue) && holding.currentPrice > 0);
  const hasCost = open.every(holding => Number.isFinite(holding.costBasis) && holding.costBasis > 0);
  const value = !incomplete && priced ? open.reduce((sum, holding) => sum + holding.currentValue, 0) : null;
  const cost = !incomplete && hasCost ? open.reduce((sum, holding) => sum + holding.costBasis, 0) : null;
  const gain = value !== null && cost > 0 ? value - cost : null;
  return { value, cost, gain, rate: gain === null ? null : gain / cost,
    reason: reason ?? (!hasCost ? 'ต้นทุนที่ยังถือเป็นศูนย์หรือไม่มีข้อมูล' : !priced ? 'ยังไม่มีราคาล่าสุดครบทุกสินทรัพย์' : null) };
}
