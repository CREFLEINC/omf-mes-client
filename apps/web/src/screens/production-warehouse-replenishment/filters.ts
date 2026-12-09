import type {
  MaterialIssueRequestListQuery,
  ReplenishmentArrivalListQuery,
  ReplenishmentItemListQuery,
  ReplenishmentOriginCode,
} from './api-types';
import { FILTER_STATUSES, SERVER_STATUS, type ReplenishmentStatus } from './types';

/**
 * 옛 보기 주소 `?view=`(요청 · 진행 · 도착 대기 · 관리 품목) — 세 보기를 한 목록으로 합쳤다(사용자 결정 2026-12-09).
 * `readLegacyView` 가 새 주소로 바꾼다. 관리 품목 보기(`items`)는 자동 보충 설정 탭으로 넘긴다.
 */
export const ITEMS_VIEW_PARAM = 'items';

/** 출고 전표 찾기 조건(계약 §2 arrivals) — 상세의 [수령]이 그 요청의 도착 대기 출고를 찾을 때 쓴다. */
export interface ArrivalFilters {
  warehouse: string;
  from: string;
  to: string;
}

/** 창고 보충 요청 목록 조건. */
export interface RequestFilters {
  warehouse: string;
  item: string;
  origin: '' | ReplenishmentOriginCode;
  /** 비어 있으면 전부다. */
  statuses: ReplenishmentStatus[];
  from: string;
  to: string;
  /** 도착 대기만 — 생산 창고가 아직 받지 않은 출고가 있는 요청(옛 도착 대기 보기). */
  unreceived: boolean;
}

export interface ItemFilters {
  warehouse: string;
  item: string;
  source: string;
  belowOnly: boolean;
}

export const EMPTY_REQUEST_FILTERS: RequestFilters = {
  warehouse: '',
  item: '',
  origin: '',
  statuses: [],
  from: '',
  to: '',
  unreceived: false,
};

export const EMPTY_ITEMS: ItemFilters = { warehouse: '', item: '', source: '', belowOnly: false };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[1-9]\d*$/;
const readDate = (value: string | null): string =>
  value !== null && DATE.test(value) ? value : '';
const readId = (value: string | null): string => (value !== null && ID.test(value) ? value : '');

export const readPlant = (params: URLSearchParams): string => readId(params.get('plant'));

export const readSelectedId = (params: URLSearchParams): number | null => {
  const id = readId(params.get('id'));
  return id === '' ? null : Number(id);
};

export const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get('page'));
  return Number.isInteger(page) && page > 1 ? page : 1;
};

export const readRequestFilters = (params: URLSearchParams): RequestFilters => {
  const origin = params.get('origin');
  return {
    warehouse: readId(params.get('pw')),
    item: readId(params.get('item')),
    origin: origin === 'DIRECT' || origin === 'AUTO' ? origin : '',
    statuses: params
      .getAll('st')
      .filter((value): value is ReplenishmentStatus =>
        FILTER_STATUSES.includes(value as ReplenishmentStatus),
      ),
    from: readDate(params.get('from')),
    to: readDate(params.get('to')),
    unreceived: params.get('unr') === '1',
  };
};

/** 작성 중인가 — 오른쪽 칸이 보충 요청 작성 양식이다(`new=1`). */
export const readCreating = (params: URLSearchParams): boolean => params.get('new') === '1';

export const readItems = (params: URLSearchParams): ItemFilters => ({
  warehouse: readId(params.get('ipw')),
  item: readId(params.get('iitem')),
  source: readId(params.get('isrc')),
  belowOnly: params.get('below') === '1',
});

export interface ScreenState {
  plant: string;
  filters: RequestFilters;
  page: number;
  /** 고른 요청. */
  id: number | null;
  /** 오른쪽 칸이 보충 요청 작성 양식인가. 요청을 고르면 풀린다. */
  creating: boolean;
}

/** 기본값은 주소에 적지 않는다. */
export const toSearchParams = (state: ScreenState): URLSearchParams => {
  const params = new URLSearchParams();
  if (state.plant !== '') params.set('plant', state.plant);
  const p = state.filters;
  if (p.warehouse !== '') params.set('pw', p.warehouse);
  if (p.item !== '') params.set('item', p.item);
  if (p.origin !== '') params.set('origin', p.origin);
  for (const status of p.statuses) params.append('st', status);
  if (p.from !== '') params.set('from', p.from);
  if (p.to !== '') params.set('to', p.to);
  if (p.unreceived) params.set('unr', '1');
  if (state.page > 1) params.set('page', String(state.page));
  if (state.id !== null) params.set('id', String(state.id));
  else if (state.creating) params.set('new', '1');
  return params;
};

/**
 * 옛 보기 주소를 새 주소로 — 바꿀 것이 없으면 null. 요청 보기는 작성 양식(`new=1`), 도착 대기는 「도착 대기만」(`unr=1`,
 * 생산 창고 `aw` → `pw`), 진행은 그대로 목록이다. 관리 품목(`items`)은 화면이 자동 보충 설정 탭으로 넘긴다.
 */
export const readLegacyView = (params: URLSearchParams): URLSearchParams | null => {
  const view = params.get('view');
  if (view === null || view === ITEMS_VIEW_PARAM) return null;
  const next = new URLSearchParams(params);
  for (const key of ['view', 'aw', 'afrom', 'ato', 'asort']) next.delete(key);
  if (view === 'request' && !next.has('id')) next.set('new', '1');
  if (view === 'arrival') {
    next.set('unr', '1');
    const warehouse = readId(params.get('aw'));
    if (warehouse !== '' && !next.has('pw')) next.set('pw', warehouse);
  }
  return next;
};

/** 자동 보충 설정 탭의 주소 — 공장 · 관리 품목 조건 · 쪽. 기본값은 적지 않는다. */
export interface AutoSettingsState {
  plant: string;
  items: ItemFilters;
  page: number;
}

export const toAutoSettingsParams = (state: AutoSettingsState): URLSearchParams => {
  const params = new URLSearchParams();
  if (state.plant !== '') params.set('plant', state.plant);
  const i = state.items;
  if (i.warehouse !== '') params.set('ipw', i.warehouse);
  if (i.item !== '') params.set('iitem', i.item);
  if (i.source !== '') params.set('isrc', i.source);
  if (i.belowOnly) params.set('below', '1');
  if (state.page > 1) params.set('page', String(state.page));
  return params;
};

/** 요청 목록 조건(계약 §1). 상태는 서버 `replenishmentStatus` 로 거른다 — 쪽 나눔이 맞게. */
export const toRequestQuery = (
  plantId: number,
  filters: RequestFilters,
  page: number,
  size: number,
): MaterialIssueRequestListQuery => {
  const statuses = filters.statuses
    .filter((status): status is Exclude<ReplenishmentStatus, 'WAITING'> => status !== 'WAITING')
    .map((status) => SERVER_STATUS[status]);
  return {
    requestTypeCode: 'REPLENISHMENT',
    plantId,
    ...(filters.warehouse === '' ? {} : { destinationWarehouseId: Number(filters.warehouse) }),
    ...(filters.item === '' ? {} : { itemId: Number(filters.item) }),
    ...(filters.origin === '' ? {} : { replenishmentOriginCode: filters.origin }),
    ...(statuses.length === 0 ? {} : { replenishmentStatus: statuses }),
    ...(filters.from === '' ? {} : { issueWorkDateFrom: filters.from }),
    ...(filters.to === '' ? {} : { issueWorkDateTo: filters.to }),
    ...(filters.unreceived ? { hasUnreceivedIssue: true } : {}),
    page,
    size,
  };
};

export const toItemQuery = (
  plantId: number,
  filters: ItemFilters,
  page: number,
  size: number,
): ReplenishmentItemListQuery => ({
  plantId,
  ...(filters.warehouse === '' ? {} : { productionWarehouseId: Number(filters.warehouse) }),
  ...(filters.item === '' ? {} : { itemId: Number(filters.item) }),
  ...(filters.source === '' ? {} : { sourceWarehouseId: Number(filters.source) }),
  ...(filters.belowOnly ? { belowPointOnly: true } : {}),
  page,
  size,
});

export const toArrivalQuery = (
  plantId: number,
  filters: ArrivalFilters,
  page: number,
  size: number,
): ReplenishmentArrivalListQuery => ({
  plantId,
  ...(filters.warehouse === '' ? {} : { productionWarehouseId: Number(filters.warehouse) }),
  ...(filters.from === '' ? {} : { goodsIssuedFrom: filters.from }),
  ...(filters.to === '' ? {} : { goodsIssuedTo: filters.to }),
  page,
  size,
});
