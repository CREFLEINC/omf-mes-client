import { DISPLAY_STATUSES } from './status';
import type { MaterialIssueDisplayStatus, MaterialIssueRequestListQuery } from './api-types';

export interface StatusFilters {
  plant: string;
  workDate: string;
  doneDate: string;
  prodFrom: string;
  prodTo: string;
  q: string;
  warehouse: string;
  statuses: MaterialIssueDisplayStatus[];
  shortageOnly: boolean;
  failedOnly: boolean;
  groupByPlan: boolean;
  sort: ListSort;
}

export type SortColumn = 'cd' | 'wd';

export type ListSort = '' | `${SortColumn}-desc` | `${SortColumn}-asc`;

const SORTS: readonly Exclude<ListSort, ''>[] = ['cd-desc', 'cd-asc', 'wd-desc', 'wd-asc'];

export const nextSort = (sort: ListSort, column: SortColumn): ListSort =>
  sort === `${column}-desc` ? `${column}-asc` : sort === `${column}-asc` ? '' : `${column}-desc`;

export const sortOf = (sort: ListSort, column: SortColumn): 'descending' | 'ascending' | 'none' =>
  sort === `${column}-desc` ? 'descending' : sort === `${column}-asc` ? 'ascending' : 'none';

const SORT_QUERY: Record<
  Exclude<ListSort, ''>,
  NonNullable<MaterialIssueRequestListQuery['sort']>
> = {
  'cd-desc': 'issueCompletedDate,desc',
  'cd-asc': 'issueCompletedDate,asc',
  'wd-desc': 'issueWorkDate,desc',
  'wd-asc': 'issueWorkDate,asc',
};

export const EMPTY_FILTERS: StatusFilters = {
  plant: '',
  workDate: '',
  doneDate: '',
  prodFrom: '',
  prodTo: '',
  q: '',
  warehouse: '',
  statuses: [],
  shortageOnly: false,
  failedOnly: false,
  groupByPlan: false,
  sort: '',
};

const KEYS = {
  plant: 'plant',
  workDate: 'wdate',
  doneDate: 'cdate',
  prodFrom: 'pfrom',
  prodTo: 'pto',
  q: 'q',
  warehouse: 'wh',
  statuses: 'st',
  shortageOnly: 'short',
  failedOnly: 'failed',
  groupByPlan: 'group',
  sort: 'sort',
} as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[1-9]\d*$/;

const readDate = (value: string | null): string =>
  value !== null && DATE.test(value) ? value : '';
const readId = (value: string | null): string => (value !== null && ID.test(value) ? value : '');

export const readSelectedId = (params: URLSearchParams): number | null => {
  const id = readId(params.get('id'));
  return id === '' ? null : Number(id);
};

export const readFilters = (params: URLSearchParams): StatusFilters => ({
  plant: readId(params.get(KEYS.plant)),
  workDate: readDate(params.get(KEYS.workDate)) || readDate(params.get('wfrom')),
  doneDate: readDate(params.get(KEYS.doneDate)),
  prodFrom: readDate(params.get(KEYS.prodFrom)),
  prodTo: readDate(params.get(KEYS.prodTo)),
  q: params.get(KEYS.q)?.trim() ?? '',
  warehouse: readId(params.get(KEYS.warehouse)),
  statuses: params
    .getAll(KEYS.statuses)
    .filter((value): value is MaterialIssueDisplayStatus =>
      DISPLAY_STATUSES.includes(value as MaterialIssueDisplayStatus),
    ),
  shortageOnly: params.get(KEYS.shortageOnly) === '1',
  failedOnly: params.get(KEYS.failedOnly) === '1',
  groupByPlan: params.get(KEYS.groupByPlan) === '1',
  sort: SORTS.find((value) => value === params.get(KEYS.sort)) ?? '',
});

export const toSearchParams = (
  filters: StatusFilters,
  page = 1,
  size = 50,
): URLSearchParams => {
  const params = new URLSearchParams();
  for (const key of [
    'plant',
    'workDate',
    'doneDate',
    'prodFrom',
    'prodTo',
    'q',
    'warehouse',
  ] as const) {
    if (filters[key] !== '') params.set(KEYS[key], filters[key]);
  }
  for (const status of filters.statuses) params.append(KEYS.statuses, status);
  if (filters.shortageOnly) params.set(KEYS.shortageOnly, '1');
  if (filters.failedOnly) params.set(KEYS.failedOnly, '1');
  if (filters.groupByPlan) params.set(KEYS.groupByPlan, '1');
  if (filters.sort !== '') params.set(KEYS.sort, filters.sort);
  if (page > 1) params.set('page', String(page));
  if (size !== 50) params.set('size', String(size));
  return params;
};

export const toListQuery = (
  filters: StatusFilters,
  page: number,
  size: number,
): MaterialIssueRequestListQuery => ({
  ...(filters.plant === '' ? {} : { plantId: Number(filters.plant) }),
  ...(filters.workDate === ''
    ? {}
    : { issueWorkDateFrom: filters.workDate, issueWorkDateTo: filters.workDate }),
  ...(filters.doneDate === '' ? {} : { issueCompletedDate: filters.doneDate }),
  ...(filters.prodFrom === '' ? {} : { productionDateFrom: filters.prodFrom }),
  ...(filters.prodTo === '' ? {} : { productionDateTo: filters.prodTo }),
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.warehouse === '' ? {} : { sourceWarehouseId: Number(filters.warehouse) }),
  ...(filters.statuses.length === 0 ? {} : { displayStatus: [...filters.statuses] }),
  ...(filters.shortageOnly ? { hasShortage: true } : {}),
  ...(filters.failedOnly ? { releaseFailed: true } : {}),
  ...(filters.sort === '' ? {} : { sort: SORT_QUERY[filters.sort] }),
  page,
  size,
});
