import { messages } from '@omf-mes/i18n';

const t = messages.gaugeCalibration;

export interface CalibrationFilters {
  equipment: string;
  historyType: string;
  from: string;
  to: string;
}

export const EMPTY_FILTERS: CalibrationFilters = {
  equipment: '',
  historyType: '',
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

export const readFilters = (params: URLSearchParams): CalibrationFilters => {
  const equipment = params.get('equipment') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';

  return {
    equipment: isPositiveInteger(equipment) ? equipment : '',
    historyType: (params.get('type') ?? '').trim(),
    from: isCalendarDate(from) ? from : '',
    to: isCalendarDate(to) ? to : '',
  };
};

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get('page') ?? '';

  return isPositiveInteger(raw) ? Number(raw) : 1;
};

export const toSearchParams = (filters: CalibrationFilters, page: number): URLSearchParams => {
  const params = new URLSearchParams();

  if (filters.equipment !== '') params.set('equipment', filters.equipment);
  if (filters.historyType !== '') params.set('type', filters.historyType);
  if (filters.from !== '') params.set('from', filters.from);
  if (filters.to !== '') params.set('to', filters.to);
  if (page > 1) params.set('page', String(page));

  return params;
};

export const periodLockReason = (filters: CalibrationFilters): string | null => {
  const hasInvalid =
    (filters.from !== '' && !isCalendarDate(filters.from)) ||
    (filters.to !== '' && !isCalendarDate(filters.to));

  if (hasInvalid) return t.filters.periodInvalid;

  if (filters.from !== '' && filters.to !== '' && filters.to < filters.from) {
    return t.filters.periodReversed;
  }

  return null;
};

export interface CalibrationListQuery {
  equipmentId?: number;
  historyTypeCode?: string;
  performedFrom?: string;
  performedTo?: string;
  page?: number;
  size?: number;
}

export const toListQuery = (filters: CalibrationFilters, page: number): CalibrationListQuery => ({
  ...(filters.equipment === '' ? {} : { equipmentId: Number(filters.equipment) }),
  ...(filters.historyType === '' ? {} : { historyTypeCode: filters.historyType }),
  ...(filters.from === '' ? {} : { performedFrom: filters.from }),
  ...(filters.to === '' ? {} : { performedTo: filters.to }),
  ...(page > 1 ? { page } : {}),
});
