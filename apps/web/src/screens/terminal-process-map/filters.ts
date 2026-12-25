export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: ListPageSize = 100;

export type RegistrationFilter = '' | 'registered' | 'unregistered';

export interface TerminalFilters {
  q: string;
  includeInactive: boolean;
  registration: RegistrationFilter;
  type: string;
  equipment: string;
  warehouse: string;
  page: number;
  size: ListPageSize;
}

export const EMPTY_FILTERS: TerminalFilters = {
  q: '',
  includeInactive: false,
  registration: '',
  type: '',
  equipment: '',
  warehouse: '',
  page: 1,
  size: DEFAULT_PAGE_SIZE,
};

const readRegistration = (value: string | null): RegistrationFilter =>
  value === 'registered' || value === 'unregistered' ? value : '';

const readSize = (value: string | null): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === value) ?? DEFAULT_PAGE_SIZE;

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

export const readFilters = (params: URLSearchParams): TerminalFilters => {
  const page = params.get('page') ?? '';

  return {
    q: params.get('q') ?? '',
    includeInactive: params.get('includeInactive') === '1',
    registration: readRegistration(params.get('registration')),
    type: params.get('type') ?? '',
    equipment: isPositiveInteger(params.get('equipment') ?? '')
      ? (params.get('equipment') ?? '')
      : '',
    warehouse: isPositiveInteger(params.get('warehouse') ?? '')
      ? (params.get('warehouse') ?? '')
      : '',
    page: isPositiveInteger(page) ? Number(page) : 1,
    size: readSize(params.get('size')),
  };
};

export const readSelected = (params: URLSearchParams): number | null => {
  const value = params.get('terminal') ?? '';

  return isPositiveInteger(value) ? Number(value) : null;
};

export const toSearchParams = (
  filters: TerminalFilters,
  selected: number | null,
): URLSearchParams => {
  const params = new URLSearchParams();

  if (filters.q !== '') params.set('q', filters.q);
  if (filters.includeInactive) params.set('includeInactive', '1');
  if (filters.registration !== '') params.set('registration', filters.registration);
  if (filters.type !== '') params.set('type', filters.type);
  if (filters.equipment !== '') params.set('equipment', filters.equipment);
  if (filters.warehouse !== '') params.set('warehouse', filters.warehouse);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.size !== DEFAULT_PAGE_SIZE) params.set('size', String(filters.size));
  if (selected !== null) params.set('terminal', String(selected));

  return params;
};
