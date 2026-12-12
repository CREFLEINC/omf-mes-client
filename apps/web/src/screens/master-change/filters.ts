import type { paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { PeriodInput } from './period';

type EventQueryParams = NonNullable<paths['/audit/events']['get']['parameters']['query']>;

const t = messages.masterChange;

export interface EventFilters {
  targetType: string;
  targetId: string;
  eventType: string;
  performedBy: string;
  correlationId: string;
}

export const EMPTY_FILTERS: EventFilters = {
  targetType: '',
  targetId: '',
  eventType: '',
  performedBy: '',
  correlationId: '',
};

const URL_KEYS: Record<keyof EventFilters, string> = {
  targetType: 'type',
  targetId: 'target',
  eventType: 'event',
  performedBy: 'by',
  correlationId: 'corr',
};

const NON_NEGATIVE_INTEGER = /^\d+$/;

const readNumberFilter = (raw: string): string => (NON_NEGATIVE_INTEGER.test(raw) ? raw : '');

export const readFilters = (params: URLSearchParams): EventFilters => ({
  targetType: params.get(URL_KEYS.targetType) ?? '',
  targetId: readNumberFilter(params.get(URL_KEYS.targetId) ?? ''),
  eventType: params.get(URL_KEYS.eventType) ?? '',
  performedBy: readNumberFilter(params.get(URL_KEYS.performedBy) ?? ''),
  correlationId: params.get(URL_KEYS.correlationId) ?? '',
});

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get('page') ?? '';

  return NON_NEGATIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
};

export const toSearchParams = (
  period: PeriodInput,
  filters: EventFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams({ from: period.from, to: period.to });

  const entries: [string, string][] = [
    [URL_KEYS.targetType, filters.targetType],
    [URL_KEYS.targetId, readNumberFilter(filters.targetId)],
    [URL_KEYS.eventType, filters.eventType],
    [URL_KEYS.performedBy, readNumberFilter(filters.performedBy)],
    [URL_KEYS.correlationId, filters.correlationId],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (page > 1) next.set('page', String(page));

  return next;
};

export interface EventFilterQuery {
  targetTypeCode?: EventQueryParams['targetTypeCode'];
  targetId?: number;
  eventTypeCode?: string;
  performedBy?: number;
  correlationId?: string;
}

export const toFilterQuery = (filters: EventFilters): EventFilterQuery => {
  const targetId = readNumberFilter(filters.targetId);
  const performedBy = readNumberFilter(filters.performedBy);

  return {
    ...(filters.targetType === ''
      ? {}
      : { targetTypeCode: filters.targetType as EventQueryParams['targetTypeCode'] }),
    ...(targetId === '' ? {} : { targetId: Number(targetId) }),
    ...(filters.eventType === '' ? {} : { eventTypeCode: filters.eventType }),
    ...(performedBy === '' ? {} : { performedBy: Number(performedBy) }),
    ...(filters.correlationId === '' ? {} : { correlationId: filters.correlationId }),
  };
};

export interface FilterChip {
  key: keyof EventFilters;
  label: string;
  removeLabel: string;
}

export const toFilterChips = (filters: EventFilters): FilterChip[] => {
  const candidates: FilterChip[] = [
    {
      key: 'targetType',
      label: t.filters.chipTargetType(filters.targetType),
      removeLabel: t.filters.chipRemoveTargetType,
    },
    {
      key: 'targetId',
      label: t.filters.chipTargetId(filters.targetId),
      removeLabel: t.filters.chipRemoveTargetId,
    },
    {
      key: 'eventType',
      label: t.filters.chipEventType(filters.eventType),
      removeLabel: t.filters.chipRemoveEventType,
    },
    {
      key: 'performedBy',
      label: t.filters.chipPerformedBy(filters.performedBy),
      removeLabel: t.filters.chipRemovePerformedBy,
    },
    {
      key: 'correlationId',
      label: t.filters.chipCorrelationId(filters.correlationId),
      removeLabel: t.filters.chipRemoveCorrelationId,
    },
  ];

  return candidates.filter((chip) => filters[chip.key] !== '');
};

export const hasAnyFilter = (filters: EventFilters): boolean =>
  Object.values(filters).some((value) => value !== '');
