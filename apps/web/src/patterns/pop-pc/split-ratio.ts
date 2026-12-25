const MIN_PANE = { x: 240, y: 110 } as const;

export const clampRatio = (first: number, total: number, axis: 'x' | 'y'): number => {
  if (total <= 0) return 0.5;
  const min = Math.min(MIN_PANE[axis] / total, 0.5);

  return Math.min(1 - min, Math.max(min, first / total));
};

export const parseRatio = (raw: string | null): number | null => {
  const ratio = raw === null ? Number.NaN : Number.parseFloat(raw);

  return ratio > 0 && ratio < 1 ? ratio : null;
};
