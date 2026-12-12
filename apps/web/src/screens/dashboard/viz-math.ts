
export interface NamedQty {
  key: string;
  label: string;
  value: number;
}

export interface ShareRow extends NamedQty {
  share: number;
  length: number;
}

export const toShareRows = (entries: readonly NamedQty[]): ShareRow[] => {
  const total = entries.reduce((sum, entry) => sum + Math.max(0, entry.value), 0);
  const max = entries.reduce((top, entry) => Math.max(top, entry.value), 0);

  return entries.map((entry) => ({
    ...entry,
    share: total === 0 ? 0 : (Math.max(0, entry.value) / total) * 100,
    length: max <= 0 ? 0 : (Math.max(0, entry.value) / max) * 100,
  }));
};

export interface ParetoRow extends ShareRow {
  cumulative: number;
  vital: boolean;
}

export const PARETO_THRESHOLD = 80;

export const toParetoRows = (entries: readonly NamedQty[]): ParetoRow[] => {
  const rows = toShareRows(entries);
  let running = 0;

  return rows.map((row) => {
    const before = running;
    running += row.share;

    return { ...row, cumulative: running, vital: row.share > 0 && before < PARETO_THRESHOLD };
  });
};

export interface SeriesPoint {
  label: string;
  value: number | null;
}

export const toLineSegments = (
  points: readonly SeriesPoint[],
): { index: number; value: number }[][] => {
  const segments: { index: number; value: number }[][] = [];
  let current: { index: number; value: number }[] = [];

  points.forEach((point, index) => {
    if (point.value === null) {
      if (current.length > 0) segments.push(current);
      current = [];
      return;
    }
    current.push({ index, value: point.value });
  });
  if (current.length > 0) segments.push(current);

  return segments;
};

export const toRateDomain = (values: readonly (number | null)[]): { min: number; max: number } => {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) return { min: 0, max: 100 };

  const low = Math.min(...present);
  const high = Math.max(...present);
  const pad = Math.max(1, (high - low) * 0.2);

  return {
    min: Math.max(0, Math.floor(low - pad)),
    max: Math.min(100, Math.ceil(high + pad)),
  };
};
