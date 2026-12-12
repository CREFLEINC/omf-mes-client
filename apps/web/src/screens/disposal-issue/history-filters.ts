import { messages } from '@omf-mes/i18n';

import {
  LIST_PAGE_SIZES,
  normalizeText,
  PAGE_SIZE,
  readDateFilter,
  readNumberFilter,
  type ListPageSize,
} from './filters';

const t = messages.disposalIssue;

export interface IssueFilters {
  from: string;
  to: string;
  issueType: string;
  reason: string;
  status: string;
  q: string;
}

export const DEFAULT_ISSUE_FILTERS: IssueFilters = {
  from: '',
  to: '',
  issueType: '',
  reason: '',
  status: '',
  q: '',
};

const HISTORY_URL_KEYS = {
  from: 'ifrom',
  to: 'ito',
  issueType: 'ity',
  reason: 'irs',
  status: 'ist',
  q: 'iq',
  page: 'ipage',
  size: 'isize',
} as const;

export const HISTORY_SELECTION_KEYS = {
  goodsIssue: 'gi',
} as const;

export const readIssueFilters = (params: URLSearchParams): IssueFilters => ({
  from: readDateFilter(params.get(HISTORY_URL_KEYS.from) ?? ''),
  to: readDateFilter(params.get(HISTORY_URL_KEYS.to) ?? ''),
  issueType: normalizeText(params.get(HISTORY_URL_KEYS.issueType) ?? ''),
  reason: normalizeText(params.get(HISTORY_URL_KEYS.reason) ?? ''),
  status: normalizeText(params.get(HISTORY_URL_KEYS.status) ?? ''),
  q: params.get(HISTORY_URL_KEYS.q) ?? '',
});

export const readIssuePage = (params: URLSearchParams): number => {
  const raw = params.get(HISTORY_URL_KEYS.page) ?? '';

  return readNumberFilter(raw) === '' ? 1 : Number(raw);
};

export const readIssuePageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(HISTORY_URL_KEYS.size)) ?? PAGE_SIZE;

export const readSelectedIssueId = (params: URLSearchParams): number | null => {
  const raw = readNumberFilter(params.get(HISTORY_SELECTION_KEYS.goodsIssue) ?? '');

  return raw === '' ? null : Number(raw);
};

export const toHistorySearchParams = (
  filters: IssueFilters,
  page: number,
  size: number = PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [HISTORY_URL_KEYS.from, readDateFilter(filters.from)],
    [HISTORY_URL_KEYS.to, readDateFilter(filters.to)],
    [HISTORY_URL_KEYS.issueType, normalizeText(filters.issueType)],
    [HISTORY_URL_KEYS.reason, normalizeText(filters.reason)],
    [HISTORY_URL_KEYS.status, normalizeText(filters.status)],
    [HISTORY_URL_KEYS.q, normalizeText(filters.q)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (page > 1) next.set(HISTORY_URL_KEYS.page, String(page));
  if (size !== PAGE_SIZE) next.set(HISTORY_URL_KEYS.size, String(size));

  return next;
};

export interface IssueFilterQuery {
  issuedAtFrom?: string;
  issuedAtTo?: string;
  issueTypeCode?: string;
  reasonCode?: string;
  statusCode?: string;
  q?: string;
}

export const toIssueFilterQuery = (filters: IssueFilters): IssueFilterQuery => {
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);
  const issueType = normalizeText(filters.issueType);
  const reason = normalizeText(filters.reason);
  const status = normalizeText(filters.status);
  const query = normalizeText(filters.q);

  return {
    ...(from === '' ? {} : { issuedAtFrom: from }),
    ...(to === '' ? {} : { issuedAtTo: to }),
    ...(issueType === '' ? {} : { issueTypeCode: issueType }),
    ...(reason === '' ? {} : { reasonCode: reason }),
    ...(status === '' ? {} : { statusCode: status }),
    ...(query === '' ? {} : { q: query }),
  };
};

export type IssueChipFilterKey = 'period' | 'issueType' | 'reason' | 'status' | 'q';

export type RemovableIssueChipKey = Exclude<IssueChipFilterKey, 'period'>;

export type IssueFilterChip =
  | { key: 'period'; label: string; removeLabel: null }
  | { key: RemovableIssueChipKey; label: string; removeLabel: string };

const periodLabel = (from: string, to: string): string => {
  if (from !== '' && to !== '') return t.historyFilters.chipPeriodBoth(from, to);

  return from !== '' ? t.historyFilters.chipPeriodFrom(from) : t.historyFilters.chipPeriodTo(to);
};

export const toIssueFilterChips = (filters: IssueFilters): IssueFilterChip[] => {
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);
  const issueType = normalizeText(filters.issueType);
  const reason = normalizeText(filters.reason);
  const status = normalizeText(filters.status);
  const query = normalizeText(filters.q);

  const candidates: [IssueFilterChip, string][] = [
    [{ key: 'period', label: periodLabel(from, to), removeLabel: null }, from === '' ? to : from],
    [
      {
        key: 'issueType',
        label: t.historyFilters.chipIssueType(issueType),
        removeLabel: t.historyFilters.chipRemoveIssueType,
      },
      issueType,
    ],
    [
      {
        key: 'reason',
        label: t.historyFilters.chipReason(reason),
        removeLabel: t.historyFilters.chipRemoveReason,
      },
      reason,
    ],
    [
      {
        key: 'status',
        label: t.historyFilters.chipStatus(status),
        removeLabel: t.historyFilters.chipRemoveStatus,
      },
      status,
    ],
    [
      {
        key: 'q',
        label: t.historyFilters.chipQ(query),
        removeLabel: t.historyFilters.chipRemoveQ,
      },
      query,
    ],
  ];

  return candidates.filter(([, value]) => value !== '').map(([chip]) => chip);
};

export const clearIssueFilter = (
  filters: IssueFilters,
  key: RemovableIssueChipKey,
): IssueFilters => ({
  ...filters,
  [key]: '',
});
