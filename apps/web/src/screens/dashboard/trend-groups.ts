import { messages } from '@omf-mes/i18n';

import type { DashboardTrendPointView } from './types';

const t = messages.dashboard;

const GROUP_COLORS = [
  'var(--dash-group-1)',
  'var(--dash-group-2)',
  'var(--dash-group-3)',
  'var(--dash-group-4)',
  'var(--dash-group-5)',
  'var(--dash-group-6)',
] as const;

export const GROUP_COLOR_COUNT = GROUP_COLORS.length;

const OTHER_COLOR = 'var(--dash-group-other)';
const UNCLASSIFIED_COLOR = 'var(--dash-group-none)';

type GroupedPoint = Pick<DashboardTrendPointView, 'groups'>;

export interface TrendGroupSeries {
  key: string;
  label: string;
  color: string;
}

export interface TrendGroupPalette {
  series: TrendGroupSeries[];
  colorOf: (code: string | null) => string | undefined;
  segmentsOf: (point: GroupedPoint) => (TrendGroupSeries & { qty: number })[];
}

const OTHER_KEY = 'other:';
const UNCLASSIFIED_KEY = 'none:';

export const toTrendGroupPalette = (points: readonly GroupedPoint[]): TrendGroupPalette | null => {
  if (points.every((point) => point.groups === null)) return null;

  const totals = new Map<string, { label: string; qty: number }>();
  let unclassifiedQty = 0;
  for (const group of points.flatMap((point) => point.groups ?? [])) {
    if (group.totalQty <= 0) continue;
    if (group.itemGroupCode === null) {
      unclassifiedQty += group.totalQty;
      continue;
    }
    const before = totals.get(group.itemGroupCode);
    totals.set(group.itemGroupCode, {
      label: group.itemGroupName ?? group.itemGroupCode,
      qty: (before?.qty ?? 0) + group.totalQty,
    });
  }

  const byCode = (left: string, right: string): number =>
    left < right ? -1 : left > right ? 1 : 0;
  const largest = [...totals]
    .sort(([leftCode, left], [rightCode, right]) =>
      left.qty === right.qty ? byCode(leftCode, rightCode) : right.qty - left.qty,
    )
    .slice(0, GROUP_COLOR_COUNT)
    .sort(([left], [right]) => byCode(left, right));
  const colored = new Set(largest.map(([code]) => code));

  const keyOf = (code: string | null): string | undefined => {
    if (code === null) return unclassifiedQty > 0 ? UNCLASSIFIED_KEY : undefined;
    if (colored.has(code)) return `group:${code}`;

    return totals.has(code) ? OTHER_KEY : undefined;
  };

  const series: TrendGroupSeries[] = [
    ...largest.map(([code, { label }], index) => ({
      key: `group:${code}`,
      label,
      color: GROUP_COLORS[index] ?? OTHER_COLOR,
    })),
    ...(totals.size > colored.size
      ? [{ key: OTHER_KEY, label: t.trend.otherGroups, color: OTHER_COLOR }]
      : []),
    ...(unclassifiedQty > 0
      ? [{ key: UNCLASSIFIED_KEY, label: t.itemGroup.unclassified, color: UNCLASSIFIED_COLOR }]
      : []),
  ];

  return {
    series,
    colorOf: (code) => {
      const key = keyOf(code);

      return series.find((entry) => entry.key === key)?.color;
    },
    segmentsOf: (point) => {
      const qtyByKey = new Map<string, number>();
      for (const group of point.groups ?? []) {
        const key = keyOf(group.itemGroupCode);
        if (key === undefined || group.totalQty <= 0) continue;
        qtyByKey.set(key, (qtyByKey.get(key) ?? 0) + group.totalQty);
      }

      return series.flatMap((entry) => {
        const qty = qtyByKey.get(entry.key);

        return qty === undefined ? [] : [{ ...entry, qty }];
      });
    },
  };
};
