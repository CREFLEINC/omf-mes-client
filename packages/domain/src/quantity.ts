const PRECISION = 1e6;

export const roundQty = (qty: number): number => Math.round(qty * PRECISION) / PRECISION;

export const splitByUnit = (
  qty: number,
  unit: number,
): { count: number; rest: number | null } | null => {
  if (!(unit > 0) || !(qty > 0)) return null;
  const count = Math.floor(roundQty(qty / unit));
  const rest = roundQty(qty - count * unit);
  return { count, rest: rest > 0 ? rest : null };
};

export const formatQty = (qty: number): string =>
  qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 });
