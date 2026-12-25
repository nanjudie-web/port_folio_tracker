export function planCashAllocation(groups, budget) {
  const total = groups.reduce((sum, group) => sum + group.currentValue, 0);
  const cents = Math.round(budget * 100);
  const targets = groups.reduce((sum, group) => sum + group.target, 0);
  if (!Number.isSafeInteger(cents) || cents < 0 || !Number.isFinite(total) ||
    groups.some(group => !Number.isFinite(group.target) || group.target < 0 || group.target > 100) ||
    Math.abs(targets - 100) > 1e-6) return null;

  const projected = total + cents / 100;
  const gaps = groups.map(group => Math.max(0, projected * group.target / 100 - group.currentValue));
  const shortfall = gaps.reduce((sum, gap) => sum + gap, 0);
  const shares = gaps.map(gap => shortfall > 0 ? cents * gap / shortfall : 0);
  const allocations = shares.map(Math.floor);
  const remainder = cents - allocations.reduce((sum, value) => sum + value, 0);
  shares.map((share, index) => ({ index, fraction: share - allocations[index] }))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, remainder)
    .forEach(({ index }) => { allocations[index] += 1; });
  return groups.map((group, index) => ({
    ...group,
    add: allocations[index] / 100,
    projectedWeight: projected > 0 ? (group.currentValue + allocations[index] / 100) / projected : null,
  }));
}
