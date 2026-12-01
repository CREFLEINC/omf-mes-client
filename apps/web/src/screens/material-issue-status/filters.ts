import { DISPLAY_STATUSES } from './status';
import type { MaterialIssueDisplayStatus, MaterialIssueRequestListQuery } from './api-types';

/** 조회 조건 — 모두 주소가 갖는다(새로고침 · 뒤로가기 · 공유가 같은 결과). */
export interface StatusFilters {
  plant: string;
  /** FR-023 — 출고 예정일 하나(그날로 issueWorkDateFrom = To). 비우면 거르지 않는다. */
  workDate: string;
  /** FR-023b — 출고 완료일 하나(issueCompletedDate). 비우면 거르지 않는다. */
  doneDate: string;
  prodFrom: string;
  prodTo: string;
  q: string;
  warehouse: string;
  /** 비어 있으면 전부다. */
  statuses: MaterialIssueDisplayStatus[];
  shortageOnly: boolean;
  failedOnly: boolean;
  groupByPlan: boolean;
  /** FR-023a — 「출고 완료일」 정렬. 비우면 서버 기본 순서. */
  sort: CompletedSort;
}

/** 주소 값 — cd-desc(내림차순) · cd-asc(오름차순) · ''(기본). */
export type CompletedSort = '' | 'cd-desc' | 'cd-asc';

/** 열 제목을 누를 때의 순환 — 내림차순 → 오름차순 → 기본. */
export const nextCompletedSort = (sort: CompletedSort): CompletedSort =>
  sort === '' ? 'cd-desc' : sort === 'cd-desc' ? 'cd-asc' : '';

const SORT_QUERY: Record<
  Exclude<CompletedSort, ''>,
  NonNullable<MaterialIssueRequestListQuery['sort']>
> = {
  'cd-desc': 'issueCompletedDate,desc',
  'cd-asc': 'issueCompletedDate,asc',
};

export type StatusView = 'list' | 'shortage';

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

export const readView = (params: URLSearchParams): StatusView =>
  params.get('view') === 'shortage' ? 'shortage' : 'list';

export const readSelectedId = (params: URLSearchParams): number | null => {
  const id = readId(params.get('id'));
  return id === '' ? null : Number(id);
};

export const readFilters = (params: URLSearchParams): StatusFilters => ({
  plant: readId(params.get(KEYS.plant)),
  /* 옛 링크(wfrom · wto 범위)는 wfrom 을 그 날로 읽는다(FR-023). */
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
  sort: (['cd-desc', 'cd-asc'] as const).find((value) => value === params.get(KEYS.sort)) ?? '',
});

/** 기본값은 주소에 적지 않는다. 고른 요청(`id`)과 쪽은 조건이 바뀌면 비운다. */
export const toSearchParams = (
  view: StatusView,
  filters: StatusFilters,
  page = 1,
  /** 고른 쪽 크기 — 기본(50)이면 적지 않는다(#360). */
  size = 50,
): URLSearchParams => {
  const params = new URLSearchParams();
  if (view === 'shortage') params.set('view', 'shortage');
  for (const key of ['plant', 'workDate', 'doneDate', 'prodFrom', 'prodTo', 'q', 'warehouse'] as const) {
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

/** 계약 조건(계약 §1). 묶음 보기는 화면만의 일이라 싣지 않는다. */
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
