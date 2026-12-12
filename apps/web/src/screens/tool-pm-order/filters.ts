import type { MoldListQuery } from './queries';

const ON = '1';
const OFF = '0';

export const SORT_VALUES = ['SHOT_USAGE_DESC', 'NEXT_PM_ASC', 'CODE'] as const;
export type ToolSort = (typeof SORT_VALUES)[number];

export const DEFAULT_SORT: ToolSort = 'SHOT_USAGE_DESC';
export const DEFAULT_DUE_ONLY = true;
export const DEFAULT_WITHOUT_OPEN_ORDER = true;

export interface ToolFilters {
  plant: string;
  dueOnly: boolean;
  withoutOpenOrder: boolean;
  guaranteedMissing: boolean;
  sort: ToolSort;
}

export const DEFAULT_FILTERS: ToolFilters = {
  plant: '',
  dueOnly: DEFAULT_DUE_ONLY,
  withoutOpenOrder: DEFAULT_WITHOUT_OPEN_ORDER,
  guaranteedMissing: false,
  sort: DEFAULT_SORT,
};

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

const readFlag = (raw: string | null, fallback: boolean): boolean => {
  if (raw === ON) return true;
  if (raw === OFF) return false;

  return fallback;
};

export const readSort = (raw: string | null): ToolSort =>
  SORT_VALUES.find((value) => value === raw) ?? DEFAULT_SORT;

export const readFilters = (params: URLSearchParams): ToolFilters => {
  const plant = params.get('plant') ?? '';

  return {
    plant: isPositiveInteger(plant) ? plant : '',
    dueOnly: readFlag(params.get('due'), DEFAULT_DUE_ONLY),
    withoutOpenOrder: readFlag(params.get('noorder'), DEFAULT_WITHOUT_OPEN_ORDER),
    guaranteedMissing: readFlag(params.get('nogtd'), false),
    sort: readSort(params.get('sort')),
  };
};

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get('page') ?? '';

  return isPositiveInteger(raw) ? Number(raw) : 1;
};

export const toSearchParams = (filters: ToolFilters, page: number): URLSearchParams => {
  const params = new URLSearchParams();

  if (filters.plant !== '') params.set('plant', filters.plant);
  if (filters.dueOnly !== DEFAULT_DUE_ONLY) params.set('due', filters.dueOnly ? ON : OFF);
  if (filters.withoutOpenOrder !== DEFAULT_WITHOUT_OPEN_ORDER) {
    params.set('noorder', filters.withoutOpenOrder ? ON : OFF);
  }
  if (filters.guaranteedMissing) params.set('nogtd', ON);
  if (filters.sort !== DEFAULT_SORT) params.set('sort', filters.sort);
  if (page > 1) params.set('page', String(page));

  return params;
};

export const toListQuery = (filters: ToolFilters, page: number): MoldListQuery => ({
  ...(filters.plant === '' ? {} : { plantId: Number(filters.plant) }),
  ...(filters.dueOnly ? { pmDueOnly: true } : {}),
  ...(filters.withoutOpenOrder ? { withOpenMaintenanceOrder: false } : {}),
  ...(filters.guaranteedMissing ? { guaranteedShotCountMissing: true } : {}),
  sort: filters.sort,
  ...(page > 1 ? { page } : {}),
});
