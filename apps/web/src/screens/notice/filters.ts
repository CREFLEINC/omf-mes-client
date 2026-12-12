import { messages } from '@omf-mes/i18n';

import { PAGE_SIZES, type PageSize } from '../../patterns/page-nav';

const t = messages.notice;

export interface NoticeFilters {
  q: string;
  statusCode: string;
  scopeCode: string;
  activeOnly: boolean;
  unacknowledgedByMe: boolean;
  overlapFrom: string;
  overlapTo: string;
  page: number;
}

export const EMPTY_FILTERS: NoticeFilters = {
  q: '',
  statusCode: '',
  scopeCode: '',
  activeOnly: true,
  unacknowledgedByMe: false,
  overlapFrom: '',
  overlapTo: '',
  page: 1,
};

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const readDate = (value: string | null): string =>
  value !== null && DATE_PATTERN.test(value) ? value : '';

export const readFilters = (params: URLSearchParams): NoticeFilters => {
  const page = params.get('page') ?? '';
  const activeOnly = params.get('activeOnly');

  return {
    q: params.get('q') ?? '',
    statusCode: params.get('statusCode') ?? '',
    scopeCode: params.get('scopeCode') ?? '',
    activeOnly: activeOnly === null ? true : activeOnly !== '0',
    unacknowledgedByMe: params.get('unacknowledgedByMe') === '1',
    overlapFrom: readDate(params.get('overlapFrom')),
    overlapTo: readDate(params.get('overlapTo')),
    page: isPositiveInteger(page) ? Number(page) : 1,
  };
};

export const readSize = (params: URLSearchParams): PageSize | null => {
  const size = Number(params.get('size') ?? '');

  return PAGE_SIZES.find((option) => option === size) ?? null;
};

export const readSelected = (params: URLSearchParams): number | null => {
  const value = params.get('notice') ?? '';

  return isPositiveInteger(value) ? Number(value) : null;
};

export const toSearchParams = (
  filters: NoticeFilters,
  selected: number | null,
  size: PageSize | null = null,
): URLSearchParams => {
  const params = new URLSearchParams();

  if (filters.q !== '') params.set('q', filters.q);
  if (filters.statusCode !== '') params.set('statusCode', filters.statusCode);
  if (filters.scopeCode !== '') params.set('scopeCode', filters.scopeCode);
  if (!filters.activeOnly) params.set('activeOnly', '0');
  if (filters.unacknowledgedByMe) params.set('unacknowledgedByMe', '1');
  if (filters.overlapFrom !== '') params.set('overlapFrom', filters.overlapFrom);
  if (filters.overlapTo !== '') params.set('overlapTo', filters.overlapTo);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (size !== null) params.set('size', String(size));
  if (selected !== null) params.set('notice', String(selected));

  return params;
};

export type StatusTab = 'ALL' | 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'CLOSED';

export const STATUS_TABS: readonly StatusTab[] = [
  'ALL',
  'DRAFT',
  'SCHEDULED',
  'PUBLISHED',
  'CLOSED',
];

export const statusTabOf = (filters: NoticeFilters): StatusTab => {
  if (filters.statusCode !== '') {
    return (STATUS_TABS as readonly string[]).includes(filters.statusCode)
      ? (filters.statusCode as StatusTab)
      : 'ALL';
  }

  return filters.activeOnly ? 'PUBLISHED' : 'ALL';
};

export const withStatusTab = (tab: StatusTab): Pick<NoticeFilters, 'activeOnly' | 'statusCode'> => {
  if (tab === 'PUBLISHED') return { activeOnly: true, statusCode: '' };
  if (tab === 'ALL') return { activeOnly: false, statusCode: '' };

  return { activeOnly: false, statusCode: tab };
};

export const periodError = (filters: NoticeFilters): string | undefined => {
  if (filters.overlapFrom === '' || filters.overlapTo === '') return undefined;

  return filters.overlapTo < filters.overlapFrom ? t.filters.invalidPeriod : undefined;
};
