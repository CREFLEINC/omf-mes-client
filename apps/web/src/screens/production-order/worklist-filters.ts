import { PAGE_SIZES } from '../../patterns/page-nav';
import { DEFAULT_WORKLIST_FILTER, isWorklistFilter, type WorklistFilter } from './worklist-model';
import { isWorklistOrder, type WorklistFilters, type WorklistOrder } from './worklist-queries';

export const DEFAULT_WORKLIST_FILTERS: WorklistFilters = {
  state: DEFAULT_WORKLIST_FILTER,
  q: '',
  plannedFrom: '',
  plannedTo: '',
  item: '',
  plant: '',
  order: 'received',
  page: 1,
  size: 100,
};

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

const dateOf = (params: URLSearchParams, key: string): string => {
  const value = params.get(key) ?? '';
  return datePattern.test(value) ? value : '';
};

const positive = (value: string | null): number | null => {
  if (value === null || !/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

const LEGACY_AUTO_PLAN: Record<string, WorklistFilter> = {
  NEEDS_REVIEW: 'ACTION_REQUIRED',
  DONE: 'RELEASE_PENDING',
  ALL: 'ALL',
};

const stateOf = (params: URLSearchParams): WorklistFilter => {
  const value = params.get('state');
  if (isWorklistFilter(value)) return value;
  return LEGACY_AUTO_PLAN[params.get('autoPlan') ?? ''] ?? DEFAULT_WORKLIST_FILTER;
};

const orderOf = (value: string | null): WorklistOrder =>
  isWorklistOrder(value) ? value : 'received';

export const readWorklistFilters = (params: URLSearchParams): WorklistFilters => {
  const size = positive(params.get('size'));
  return {
    state: stateOf(params),
    q: (params.get('q') ?? '').trim(),
    plannedFrom: dateOf(params, 'plannedFrom'),
    plannedTo: dateOf(params, 'plannedTo'),
    item: String(positive(params.get('item')) ?? ''),
    plant: String(positive(params.get('plant')) ?? ''),
    order: orderOf(params.get('order')),
    page: positive(params.get('page')) ?? 1,
    size: size !== null && (PAGE_SIZES as readonly number[]).includes(size) ? size : 100,
  };
};

export const toWorklistSearchParams = (filters: WorklistFilters): URLSearchParams => {
  const next = new URLSearchParams();
  if (filters.state !== DEFAULT_WORKLIST_FILTER) next.set('state', filters.state);
  if (filters.q !== '') next.set('q', filters.q);
  if (filters.plannedFrom !== '') next.set('plannedFrom', filters.plannedFrom);
  if (filters.plannedTo !== '') next.set('plannedTo', filters.plannedTo);
  if (filters.item !== '') next.set('item', filters.item);
  if (filters.plant !== '') next.set('plant', filters.plant);
  if (filters.order !== 'received') next.set('order', filters.order);
  if (filters.page > 1) next.set('page', String(filters.page));
  if (filters.size !== DEFAULT_WORKLIST_FILTERS.size) next.set('size', String(filters.size));
  return next;
};

export const processPath = (orderNo: string): string =>
  `/production/production-orders/${encodeURIComponent(orderNo)}`;

const REMEMBER_KEY = 'omf.erp-wo-worklist.search';

export const rememberWorklistSearch = (params: URLSearchParams): void => {
  try {
    sessionStorage.setItem(REMEMBER_KEY, params.toString());
  } catch {}
};

export const rememberedWorklistSearch = (): URLSearchParams => {
  try {
    return new URLSearchParams(sessionStorage.getItem(REMEMBER_KEY) ?? '');
  } catch {
    return new URLSearchParams();
  }
};

export const worklistPath = (params: URLSearchParams = rememberedWorklistSearch()): string => {
  const query = params.toString();
  return `/production/production-orders${query === '' ? '' : `?${query}`}`;
};
