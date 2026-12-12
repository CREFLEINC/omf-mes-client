import type { paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { PAGE_SIZES, type PageSize } from '../../patterns/page-nav';

import { directionName, interfaceName, statusName } from './message-labels';
import type { PeriodInput } from './period';

const t = messages.integrationSync;

export interface MessageFilters {
  status: string;
  iface: string;
  direction: string;
  retryMin: string;
}

export const EMPTY_FILTERS: MessageFilters = {
  status: '',
  iface: '',
  direction: '',
  retryMin: '',
};

const URL_KEYS: Record<keyof MessageFilters, string> = {
  status: 'status',
  iface: 'iface',
  direction: 'dir',
  retryMin: 'retryMin',
};

const NON_NEGATIVE_INTEGER = /^\d+$/;

const readRetryMin = (raw: string): string => (NON_NEGATIVE_INTEGER.test(raw) ? raw : '');

export const readFilters = (params: URLSearchParams): MessageFilters => ({
  status: params.get(URL_KEYS.status) ?? '',
  iface: params.get(URL_KEYS.iface) ?? '',
  direction: params.get(URL_KEYS.direction) ?? '',
  retryMin: readRetryMin(params.get(URL_KEYS.retryMin) ?? ''),
});

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get('page') ?? '';

  return NON_NEGATIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
};

export const readSize = (params: URLSearchParams): PageSize | null =>
  PAGE_SIZES.find((size) => String(size) === params.get('size')) ?? null;

export const toSearchParams = (
  period: PeriodInput,
  filters: MessageFilters,
  page: number,
  size: PageSize | null = null,
): URLSearchParams => {
  const next = new URLSearchParams({ from: period.from, to: period.to });

  const entries: [string, string][] = [
    [URL_KEYS.status, filters.status],
    [URL_KEYS.iface, filters.iface],
    [URL_KEYS.direction, filters.direction],
    [URL_KEYS.retryMin, readRetryMin(filters.retryMin)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (page > 1) next.set('page', String(page));
  if (size !== null) next.set('size', String(size));

  return next;
};

type MessageQueryParams = NonNullable<paths['/integration/messages']['get']['parameters']['query']>;

export interface MessageFilterQuery {
  statusCode?: string;
  interfaceCode?: string;
  directionCode?: MessageQueryParams['directionCode'];
  targetTypeCode?: string;
  retryCountMin?: number;
}

export const toFilterQuery = (filters: MessageFilters): MessageFilterQuery => {
  const retryMin = readRetryMin(filters.retryMin);

  return {
    ...(filters.status === '' ? {} : { statusCode: filters.status }),
    ...(filters.iface === '' ? {} : { interfaceCode: filters.iface }),
    ...(filters.direction === ''
      ? {}
      : { directionCode: filters.direction as MessageQueryParams['directionCode'] }),
    ...(retryMin === '' ? {} : { retryCountMin: Number(retryMin) }),
  };
};

export interface FilterChip {
  key: keyof MessageFilters;
  label: string;
  removeLabel: string;
}

export const toFilterChips = (filters: MessageFilters): FilterChip[] => {
  const candidates: FilterChip[] = [
    {
      key: 'status',
      label: t.filters.chipStatus(statusName(filters.status)),
      removeLabel: t.filters.chipRemoveStatus,
    },
    {
      key: 'iface',
      label: t.filters.chipInterface(interfaceName(filters.iface)),
      removeLabel: t.filters.chipRemoveInterface,
    },
    {
      key: 'direction',
      label: t.filters.chipDirection(directionName(filters.direction)),
      removeLabel: t.filters.chipRemoveDirection,
    },
    {
      key: 'retryMin',
      label: t.filters.chipRetryMin(filters.retryMin),
      removeLabel: t.filters.chipRemoveRetryMin,
    },
  ];

  return candidates.filter((chip) => filters[chip.key] !== '');
};

export const hasAnyFilter = (filters: MessageFilters): boolean =>
  Object.values(filters).some((value) => value !== '');
