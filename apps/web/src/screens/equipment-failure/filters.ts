import { messages } from '@omf-mes/i18n';

import { DONE_STATUS, HANDLING_STATUS, RECEIVED_STATUS } from './types';

const t = messages.equipmentFailure;

const ON = '1';
const OFF = '0';

export const DEFAULT_OPEN_ONLY = true;

export const ELAPSED_DESC_SORT = 'elapsedDesc';

export const STATUS_CODES: readonly string[] = [RECEIVED_STATUS, HANDLING_STATUS, DONE_STATUS];

export interface FailureFilters {
  equipment: string;
  status: string;
  openOnly: boolean;
  withoutOrder: boolean;
  from: string;
  to: string;
}

export const DEFAULT_FILTERS: FailureFilters = {
  equipment: '',
  status: '',
  openOnly: DEFAULT_OPEN_ONLY,
  withoutOrder: false,
  from: '',
  to: '',
};

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isCalendarDate = (value: string): boolean => {
  const match = DATE_PATTERN.exec(value);
  if (match === null) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

const readFlag = (raw: string | null, fallback: boolean): boolean => {
  if (raw === ON) return true;
  if (raw === OFF) return false;

  return fallback;
};

export const readFilters = (params: URLSearchParams): FailureFilters => {
  const equipment = params.get('equipment') ?? '';
  const status = (params.get('status') ?? '').trim();
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';

  return {
    equipment: isPositiveInteger(equipment) ? equipment : '',
    status: STATUS_CODES.includes(status) ? status : '',
    openOnly: readFlag(params.get('open'), DEFAULT_OPEN_ONLY),
    withoutOrder: readFlag(params.get('noorder'), false),
    from: isCalendarDate(from) ? from : '',
    to: isCalendarDate(to) ? to : '',
  };
};

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get('page') ?? '';

  return isPositiveInteger(raw) ? Number(raw) : 1;
};

export const readSelected = (params: URLSearchParams): number | null => {
  const raw = params.get('breakdown') ?? '';

  return isPositiveInteger(raw) ? Number(raw) : null;
};

export const toSearchParams = (
  filters: FailureFilters,
  page: number,
  selected: number | null,
): URLSearchParams => {
  const params = new URLSearchParams();

  if (filters.equipment !== '') params.set('equipment', filters.equipment);
  if (filters.status !== '') params.set('status', filters.status);
  if (filters.openOnly !== DEFAULT_OPEN_ONLY) params.set('open', filters.openOnly ? ON : OFF);
  if (filters.withoutOrder) params.set('noorder', ON);
  if (filters.from !== '') params.set('from', filters.from);
  if (filters.to !== '') params.set('to', filters.to);
  if (page > 1) params.set('page', String(page));
  if (selected !== null) params.set('breakdown', String(selected));

  return params;
};

export const periodLockReason = (filters: FailureFilters): string | null => {
  const hasInvalid =
    (filters.from !== '' && !isCalendarDate(filters.from)) ||
    (filters.to !== '' && !isCalendarDate(filters.to));

  if (hasInvalid) return t.filters.periodInvalid;

  if (filters.from !== '' && filters.to !== '' && filters.to < filters.from) {
    return t.filters.periodReversed;
  }

  return null;
};

export interface FailureListQuery {
  equipmentId?: number;
  statusCode?: string;
  openOnly?: boolean;
  withoutMaintenanceOrder?: boolean;
  reportedFrom?: string;
  reportedTo?: string;
  sort?: string;
  page?: number;
  size?: number;
}

export const toListQuery = (filters: FailureFilters, page: number): FailureListQuery => ({
  ...(filters.equipment === '' ? {} : { equipmentId: Number(filters.equipment) }),
  ...(filters.status === '' ? {} : { statusCode: filters.status }),
  ...(filters.openOnly ? { openOnly: true } : {}),
  ...(filters.withoutOrder ? { withoutMaintenanceOrder: true } : {}),
  ...(filters.from === '' ? {} : { reportedFrom: filters.from }),
  ...(filters.to === '' ? {} : { reportedTo: filters.to }),
  sort: ELAPSED_DESC_SORT,
  ...(page > 1 ? { page } : {}),
});
