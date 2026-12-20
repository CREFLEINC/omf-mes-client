import { messages } from '@omf-mes/i18n';

import { inspectionTypeLabel } from './code-options';
import type { PlanFilters } from './types';

const t = messages.inspectionStandard;

const URL_KEYS = {
  hasXrf: 'xrf',
  q: 'q',
  inspectionTypeCode: 'type',
  itemId: 'item',
  includeInactive: 'inactive',
  inactiveOnly: 'usage',
  versionStatus: 'vstatus',
  page: 'page',
  size: 'size',
} as const;

export const DEFAULT_PAGE_SIZE = 50;
const PAGE_SIZE_VALUES = [10, 20, 50];

const ON = '1';
const OFF = 'off';

const POSITIVE_INTEGER = /^\d+$/;

export const readFilters = (params: URLSearchParams): PlanFilters => ({
  hasXrf: params.get(URL_KEYS.hasXrf) === ON,
  q: params.get(URL_KEYS.q) ?? '',
  inspectionTypeCode: params.get(URL_KEYS.inspectionTypeCode) ?? '',
  itemId: POSITIVE_INTEGER.test(params.get(URL_KEYS.itemId) ?? '')
    ? (params.get(URL_KEYS.itemId) ?? '')
    : '',
  includeInactive: params.get(URL_KEYS.includeInactive) === ON,
  inactiveOnly: params.get(URL_KEYS.inactiveOnly) === OFF,
  versionStatus: readVersionStatus(params.get(URL_KEYS.versionStatus)),
});

const VERSION_STATUSES = ['draft', 'confirmed', 'obsolete'] as const;

const readVersionStatus = (raw: string | null): PlanFilters['versionStatus'] =>
  VERSION_STATUSES.find((status) => status === raw) ?? '';

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(URL_KEYS.page) ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
};

export const readSize = (params: URLSearchParams): number => {
  const raw = Number(params.get(URL_KEYS.size) ?? '');

  return PAGE_SIZE_VALUES.includes(raw) ? raw : DEFAULT_PAGE_SIZE;
};

export const toSearchParams = (
  filters: PlanFilters,
  page: number,
  size: number = DEFAULT_PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  if (filters.hasXrf) next.set(URL_KEYS.hasXrf, ON);
  if (filters.q !== '') next.set(URL_KEYS.q, filters.q);
  if (filters.inspectionTypeCode !== '') {
    next.set(URL_KEYS.inspectionTypeCode, filters.inspectionTypeCode);
  }
  if (filters.itemId !== '') next.set(URL_KEYS.itemId, filters.itemId);
  if (filters.includeInactive || filters.inactiveOnly) next.set(URL_KEYS.includeInactive, ON);
  if (filters.inactiveOnly) next.set(URL_KEYS.inactiveOnly, OFF);
  if (filters.versionStatus !== '') next.set(URL_KEYS.versionStatus, filters.versionStatus);
  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== DEFAULT_PAGE_SIZE) next.set(URL_KEYS.size, String(size));

  return next;
};

export interface PlanListQuery {
  hasXrf?: boolean;
  q?: string;
  inspectionTypeCode?: string;
  itemId?: number;
  plantId?: number;
  includeInactive?: boolean;
  page?: number;
}

export const toListQuery = (
  filters: PlanFilters,
  page: number,
  size: number = DEFAULT_PAGE_SIZE,
): PlanListQuery => ({
  ...(filters.hasXrf ? { hasXrf: true } : {}),
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.inspectionTypeCode === '' ? {} : { inspectionTypeCode: filters.inspectionTypeCode }),
  ...(filters.itemId === '' ? {} : { itemId: Number(filters.itemId) }),
  ...(filters.includeInactive || filters.inactiveOnly ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  ...(size !== DEFAULT_PAGE_SIZE ? { size } : {}),
});

export interface FilterChip {
  key: keyof PlanFilters;
  label: string;
  removeLabel: string;
}

export const toFilterChips = (filters: PlanFilters, itemLabel = ''): FilterChip[] => {
  const chips: FilterChip[] = [];
  if (filters.hasXrf) chips.push({ key: 'hasXrf', label: t.filters.hasXrf, removeLabel: t.filters.chipRemoveXrf });

  if (filters.q !== '') {
    chips.push({
      key: 'q',
      label: t.filters.chipKeyword(filters.q),
      removeLabel: t.filters.chipRemoveKeyword,
    });
  }

  if (filters.inspectionTypeCode !== '') {
    chips.push({
      key: 'inspectionTypeCode',
      label: t.filters.chipInspectionType(inspectionTypeLabel(filters.inspectionTypeCode)),
      removeLabel: t.filters.chipRemoveInspectionType,
    });
  }

  if (filters.itemId !== '') {
    chips.push({
      key: 'itemId',
      label: t.filters.chipItem(itemLabel === '' ? filters.itemId : itemLabel),
      removeLabel: t.filters.chipRemoveItem,
    });
  }

  if (filters.versionStatus !== '') {
    chips.push({
      key: 'versionStatus',
      label: t.filters.chipVersionStatus(t.filters.versionStatuses[filters.versionStatus]),
      removeLabel: t.filters.chipRemoveVersionStatus,
    });
  }

  return chips;
};

export const hasAnyFilter = (filters: PlanFilters): boolean =>
  filters.hasXrf === true ||
  filters.q !== '' ||
  filters.inspectionTypeCode !== '' ||
  filters.itemId !== '' ||
  filters.includeInactive ||
  filters.inactiveOnly ||
  filters.versionStatus !== '';

export const clearFilter = (filters: PlanFilters, key: keyof PlanFilters): PlanFilters =>
  key === 'hasXrf' || key === 'includeInactive' || key === 'inactiveOnly'
    ? { ...filters, [key]: false }
    : { ...filters, [key]: '' };
