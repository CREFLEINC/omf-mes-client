const PRECISION = 1e6;

export const roundQty = (qty: number): number => Math.round(qty * PRECISION) / PRECISION;

export const formatQty = (qty: number): string =>
  qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 });
