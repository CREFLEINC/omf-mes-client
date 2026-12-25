import type { paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { DEFAULT_PAGE_SIZE, PAGE_SIZES, type PageSize } from '../../patterns/page-nav';

import { approvalTypeLabelOf } from './code-options';
import { DEFAULT_TAB, toTabScopeQuery, type InboxTab } from './tabs';
import type { InboxFilters } from './types';

const t = messages.approvalInbox;

const URL_KEYS = {
  tab: 'tab',
  approvalTypeCode: 'ty',
  statusCode: 'st',
  from: 'from',
  to: 'to',
  q: 'q',
  page: 'page',
  size: 'size',
  selected: 'rq',
} as const;

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifier = (raw: string): boolean => POSITIVE_INTEGER.test(raw) && Number(raw) >= 1;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const isExistingDate = (value: string): boolean => {
  const matched = DATE_PATTERN.exec(value);
  if (matched === null) return false;

  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const made = new Date(year, month - 1, day);

  return made.getFullYear() === year && made.getMonth() === month - 1 && made.getDate() === day;
};

const dateOf = (value: string): string => (isExistingDate(value) ? value : '');

const keywordOf = (q: string): string => q.trim();

export const EMPTY_FILTERS: InboxFilters = {
  approvalTypeCode: '',
  statusCode: '',
  from: '',
  to: '',
  q: '',
};

export const readFilters = (params: URLSearchParams): InboxFilters => ({
  approvalTypeCode: params.get(URL_KEYS.approvalTypeCode) ?? '',
  statusCode: params.get(URL_KEYS.statusCode) ?? '',
  from: dateOf(params.get(URL_KEYS.from) ?? ''),
  to: dateOf(params.get(URL_KEYS.to) ?? ''),
  q: params.get(URL_KEYS.q) ?? '',
});

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(URL_KEYS.page) ?? '';

  return isIdentifier(raw) ? Number(raw) : 1;
};

export const readSize = (params: URLSearchParams): PageSize | null => {
  const size = Number(params.get(URL_KEYS.size) ?? '');

  return PAGE_SIZES.find((option) => option === size) ?? null;
};

export const readSelectedRequestId = (params: URLSearchParams): number | null => {
  const raw = params.get(URL_KEYS.selected) ?? '';

  return isIdentifier(raw) ? Number(raw) : null;
};

export const readTabParam = (params: URLSearchParams): string | null => params.get(URL_KEYS.tab);

export const toSearchParams = (
  filters: InboxFilters,
  tab: InboxTab,
  page: number,
  size: PageSize | null = null,
): URLSearchParams => {
  const next = new URLSearchParams();
  const keyword = keywordOf(filters.q);
  const from = dateOf(filters.from);
  const to = dateOf(filters.to);

  if (tab !== DEFAULT_TAB) next.set(URL_KEYS.tab, tab);
  if (filters.approvalTypeCode !== '')
    next.set(URL_KEYS.approvalTypeCode, filters.approvalTypeCode);
  if (filters.statusCode !== '') next.set(URL_KEYS.statusCode, filters.statusCode);
  if (from !== '') next.set(URL_KEYS.from, from);
  if (to !== '') next.set(URL_KEYS.to, to);
  if (keyword !== '') next.set(URL_KEYS.q, keyword);
  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== null) next.set(URL_KEYS.size, String(size));

  return next;
};

export const toSelectionSearchParams = (
  filters: InboxFilters,
  tab: InboxTab,
  page: number,
  approvalRequestId: number | null,
  size: PageSize | null = null,
): URLSearchParams => {
  const next = toSearchParams(filters, tab, page, size);

  if (approvalRequestId !== null) next.set(URL_KEYS.selected, String(approvalRequestId));

  return next;
};

export const withoutSelection = (params: URLSearchParams): URLSearchParams => {
  const next = new URLSearchParams(params);

  next.delete(URL_KEYS.selected);

  return next;
};

type ListQueryParams = NonNullable<paths['/app/approval-requests']['get']['parameters']['query']>;

export interface RequestListQuery {
  assignedToMe?: boolean;
  pendingOnly?: boolean;
  requestedByMe?: boolean;
  approvalTypeCode?: ListQueryParams['approvalTypeCode'];
  statusCode?: string;
  requestedAtFrom?: string;
  requestedAtTo?: string;
  q?: string;
  page?: number;
  size?: number;
}

export const toRequestListQuery = (
  filters: InboxFilters,
  tab: InboxTab,
  page: number,
  size: PageSize | null = null,
): RequestListQuery => {
  const keyword = keywordOf(filters.q);
  const from = dateOf(filters.from);
  const to = dateOf(filters.to);

  return {
    ...toTabScopeQuery(tab),
    ...(filters.approvalTypeCode === ''
      ? {}
      : { approvalTypeCode: filters.approvalTypeCode as ListQueryParams['approvalTypeCode'] }),
    ...(filters.statusCode === '' ? {} : { statusCode: filters.statusCode }),
    ...(from === '' ? {} : { requestedAtFrom: from }),
    ...(to === '' ? {} : { requestedAtTo: to }),
    ...(keyword === '' ? {} : { q: keyword }),
    ...(page > 1 ? { page } : {}),
    size: size ?? DEFAULT_PAGE_SIZE,
  };
};

export type FilterChipKey = 'approvalTypeCode' | 'statusCode' | 'period' | 'q';

export interface InboxFilterChip {
  key: FilterChipKey;
  label: string;
  removeLabel: string;
}

export const toFilterChips = (filters: InboxFilters): InboxFilterChip[] => {
  const chips: InboxFilterChip[] = [];
  const keyword = keywordOf(filters.q);
  const from = dateOf(filters.from);
  const to = dateOf(filters.to);

  if (filters.approvalTypeCode !== '') {
    chips.push({
      key: 'approvalTypeCode',
      label: t.filters.chipApprovalType(approvalTypeLabelOf(filters.approvalTypeCode)),
      removeLabel: t.filters.chipRemoveApprovalType,
    });
  }

  if (filters.statusCode !== '') {
    chips.push({
      key: 'statusCode',
      label: t.filters.chipStatus(filters.statusCode),
      removeLabel: t.filters.chipRemoveStatus,
    });
  }

  if (from !== '' || to !== '') {
    const label =
      from !== '' && to !== ''
        ? t.filters.chipPeriod(from, to)
        : from !== ''
          ? t.filters.chipPeriodFrom(from)
          : t.filters.chipPeriodTo(to);

    chips.push({ key: 'period', label, removeLabel: t.filters.chipRemovePeriod });
  }

  if (keyword !== '') {
    chips.push({
      key: 'q',
      label: t.filters.chipKeyword(keyword),
      removeLabel: t.filters.chipRemoveKeyword,
    });
  }

  return chips;
};

export const clearFilter = (filters: InboxFilters, key: FilterChipKey): InboxFilters =>
  key === 'period' ? { ...filters, from: '', to: '' } : { ...filters, [key]: '' };
