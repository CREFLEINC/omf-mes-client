import { messages } from '@omf-mes/i18n';

const t = messages.stockAdjust;

export interface AdjustmentFilters {
  count: string;
  reason: string;
  from: string;
  to: string;
}

export const DEFAULT_ADJUSTMENT_FILTERS: AdjustmentFilters = {
  count: '',
  reason: '',
  from: '',
  to: '',
};

const HISTORY_URL_KEYS = {
  count: 'hc',
  reason: 'hrs',
  from: 'hfrom',
  to: 'hto',
  page: 'hpage',
  size: 'hsize',
} as const;

export const HISTORY_SELECTION_KEYS = {
  adjustment: 'ia',
} as const;

const POSITIVE_INTEGER = /^\d{1,15}$/;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const readNumberFilter = (raw: string): string =>
  POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? raw : '';

const readDateFilter = (raw: string): string => {
  const matched = DATE_PATTERN.exec(raw);

  if (matched === null) return '';

  const [, year, month, day] = matched;
  const at = new Date(`${String(year)}-${String(month)}-${String(day)}T00:00:00Z`);

  if (Number.isNaN(at.getTime())) return '';

  return at.toISOString().slice(0, 10) === raw ? raw : '';
};

const normalizeText = (raw: string): string => raw.trim();

export const readAdjustmentFilters = (params: URLSearchParams): AdjustmentFilters => ({
  count: readNumberFilter(params.get(HISTORY_URL_KEYS.count) ?? ''),
  reason: normalizeText(params.get(HISTORY_URL_KEYS.reason) ?? ''),
  from: readDateFilter(params.get(HISTORY_URL_KEYS.from) ?? ''),
  to: readDateFilter(params.get(HISTORY_URL_KEYS.to) ?? ''),
});

export const readAdjustmentPage = (params: URLSearchParams): number => {
  const raw = params.get(HISTORY_URL_KEYS.page) ?? '';

  return readNumberFilter(raw) === '' ? 1 : Number(raw);
};

export const PAGE_SIZE = 100;

export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(HISTORY_URL_KEYS.size)) ?? PAGE_SIZE;

export const readSelectedAdjustmentId = (params: URLSearchParams): number | null => {
  const raw = readNumberFilter(params.get(HISTORY_SELECTION_KEYS.adjustment) ?? '');

  return raw === '' ? null : Number(raw);
};

export const toHistorySearchParams = (
  filters: AdjustmentFilters,
  page: number,
  size: number = PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [HISTORY_URL_KEYS.count, readNumberFilter(filters.count)],
    [HISTORY_URL_KEYS.reason, normalizeText(filters.reason)],
    [HISTORY_URL_KEYS.from, readDateFilter(filters.from)],
    [HISTORY_URL_KEYS.to, readDateFilter(filters.to)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (page > 1) next.set(HISTORY_URL_KEYS.page, String(page));
  if (size !== PAGE_SIZE) next.set(HISTORY_URL_KEYS.size, String(size));

  return next;
};

export interface AdjustmentFilterQuery {
  inventoryCountId?: number;
  reasonCode?: string;
  adjustedAtFrom?: string;
  adjustedAtTo?: string;
}

export const toAdjustmentFilterQuery = (filters: AdjustmentFilters): AdjustmentFilterQuery => {
  const count = readNumberFilter(filters.count);
  const reason = normalizeText(filters.reason);
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);

  return {
    ...(count === '' ? {} : { inventoryCountId: Number(count) }),
    ...(reason === '' ? {} : { reasonCode: reason }),
    ...(from === '' ? {} : { adjustedAtFrom: from }),
    ...(to === '' ? {} : { adjustedAtTo: to }),
  };
};

export type AdjustmentChipKey = 'period' | 'count' | 'reason';

export type RemovableAdjustmentChipKey = Exclude<AdjustmentChipKey, 'period'>;

export type AdjustmentFilterChip =
  | { key: 'period'; label: string; removeLabel: null }
  | { key: RemovableAdjustmentChipKey; label: string; removeLabel: string };

export interface AdjustmentChipNames {
  count: string;
}

const periodLabel = (from: string, to: string): string => {
  if (from !== '' && to !== '') return t.historyFilters.chipPeriodBoth(from, to);

  return from !== '' ? t.historyFilters.chipPeriodFrom(from) : t.historyFilters.chipPeriodTo(to);
};

export const toAdjustmentFilterChips = (
  filters: AdjustmentFilters,
  names: AdjustmentChipNames,
): AdjustmentFilterChip[] => {
  const count = readNumberFilter(filters.count);
  const reason = normalizeText(filters.reason);
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);

  const candidates: [AdjustmentFilterChip, string][] = [
    [{ key: 'period', label: periodLabel(from, to), removeLabel: null }, from === '' ? to : from],
    [
      {
        key: 'count',
        label: t.historyFilters.chipCount(names.count),
        removeLabel: t.historyFilters.chipRemoveCount,
      },
      count,
    ],
    [
      {
        key: 'reason',
        label: t.historyFilters.chipReason(reason),
        removeLabel: t.historyFilters.chipRemoveReason,
      },
      reason,
    ],
  ];

  return candidates.filter(([, value]) => value !== '').map(([chip]) => chip);
};

export const clearAdjustmentFilter = (
  filters: AdjustmentFilters,
  key: RemovableAdjustmentChipKey,
): AdjustmentFilters => ({
  ...filters,
  [key]: '',
});
