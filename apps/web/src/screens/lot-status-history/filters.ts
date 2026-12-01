import type { paths } from '@omf-mes/api-client';

export type ScreenMode = 'lot' | 'history';

type LotStatusListQuery = NonNullable<
  NonNullable<paths['/quality/lot-statuses']['get']>['parameters']['query']
>;

export type LotStatusSort = NonNullable<LotStatusListQuery['sort']>;
export const DEFAULT_LOT_SORT: LotStatusSort = 'latestTransitionDesc';

const LOT_STATUS_SORTS: readonly LotStatusSort[] = [
  'lotNoAsc',
  'lotNoDesc',
  'itemAsc',
  'itemDesc',
  'latestTransitionAsc',
  'latestTransitionDesc',
];

/**
 * LOT 유형 「전체」. 비어 있는 값('')은 「아직 조회하지 않음」이라 둘을 가른다 — 유형 없이도
 * 조회할 수 있게 풀었다(사용자 지시 2026-09-19). 서버에는 lotTypeCode 를 빼서 보낸다.
 */
export const ALL_LOT_TYPES = 'ALL';

/** LOT 유형 공정 반제품(피처 016). 이 유형일 때만 「남은 수량 있는 것만」을 건다(피처 018 FR-017). */
export const WIP_LOT_TYPE = 'WIP';

export interface LotFilters {
  lotType: string;
  q: string;
  item: string;
  status: string;
  warehouse: string;
  location: string;
  sort: LotStatusSort;
  /** 005 FR-035 — 입하 LOT 번호(정확 일치 · 목록 · 요약에 `inboundLotNo`). 없으면 빈 값과 같다. */
  inboundLotNo?: string;
  /**
   * 005 FR-035 — 행의 입하 LOT 번호를 눌러 건 거르기(`inboundLotId`). 주소 값은 `번호:입하 LOT 번호` — 거르기 표시가 번호를
   * 다시 부르지 않게 둘을 함께 싣는다. 없으면 빈 값과 같다.
   */
  inboundLot?: string;
  /**
   * 피처 018 FR-017 — 「남은 수량 있는 것만」(LOT 유형 반제품일 때만 보이고 기본 켬). 끈 것만 `false` 이고 주소에도 끌 때만
   * 적는다. 없으면 켬과 같다. 반제품이 아닌 유형에서는 쓰지 않는다(질의에 싣지 않음).
   */
  wipRemainingOnly?: boolean;
}

/** 「남은 수량 있는 것만」이 켜져 있는가 — 칸이 없으면 켬(기본). */
export const isWipRemainingOnly = (filters: LotFilters): boolean =>
  filters.wipRemainingOnly !== false;

export interface HistoryFilters {
  from: string;
  to: string;
  actor: string;
  lot: string;
}

export const EMPTY_LOT_FILTERS: LotFilters = {
  lotType: '',
  q: '',
  item: '',
  status: '',
  warehouse: '',
  location: '',
  sort: DEFAULT_LOT_SORT,
  inboundLotNo: '',
  inboundLot: '',
};

export const EMPTY_HISTORY_FILTERS: HistoryFilters = { from: '', to: '', actor: '', lot: '' };

const URL_KEYS = {
  mode: 'mode',
  lotType: 'lotType',
  q: 'q',
  item: 'item',
  status: 'status',
  warehouse: 'warehouse',
  location: 'location',
  sort: 'sort',
  inboundLotNo: 'ilno',
  inboundLot: 'il',
  wipRemaining: 'wipRemaining',
  lotPage: 'page',
  lotPageSize: 'size',
  selectedLot: 'lot',
  historyFrom: 'from',
  historyTo: 'to',
  historyActor: 'actor',
  historyLot: 'historyLot',
  historyPage: 'historyPage',
} as const;

const POSITIVE_INTEGER = /^\d+$/;
const FIRST_PAGE = 1;

const readPositiveIntegerString = (raw: string | null): string => {
  if (raw === null || !POSITIVE_INTEGER.test(raw)) return '';
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 ? raw : '';
};

const readPositiveInteger = (raw: string | null): number | null => {
  const value = readPositiveIntegerString(raw);
  return value === '' ? null : Number(value);
};

const readLotStatusSort = (raw: string | null): LotStatusSort =>
  LOT_STATUS_SORTS.find((sort) => sort === raw) ?? DEFAULT_LOT_SORT;

export const readMode = (params: URLSearchParams): ScreenMode =>
  params.get(URL_KEYS.mode) === 'history' ? 'history' : 'lot';

/** 행에서 고른 입하 LOT. */
export interface InboundLotRef {
  inboundLotId: number;
  inboundLotNo: string;
}

/** 고른 입하 LOT 을 주소 값으로 옮긴다(`toInboundLotRef` 와 짝). */
export const toInboundLotParam = (ref: InboundLotRef): string =>
  `${String(ref.inboundLotId)}:${ref.inboundLotNo}`;

/** 주소 값 `번호:입하 LOT 번호` 를 읽는다. 번호가 1 이상 정수가 아니거나 입하 LOT 번호가 비면 `null`. */
export const toInboundLotRef = (raw: string): InboundLotRef | null => {
  const separator = raw.indexOf(':');
  if (separator < 0) return null;
  const id = readPositiveInteger(raw.slice(0, separator));
  const no = raw.slice(separator + 1).trim();
  return id === null || no === '' ? null : { inboundLotId: id, inboundLotNo: no };
};

const readInboundLotParam = (raw: string | null): string => {
  const ref = toInboundLotRef(raw ?? '');
  return ref === null ? '' : toInboundLotParam(ref);
};

export const readLotFilters = (params: URLSearchParams): LotFilters => ({
  lotType: params.get(URL_KEYS.lotType) ?? '',
  q: params.get(URL_KEYS.q) ?? '',
  item: readPositiveIntegerString(params.get(URL_KEYS.item)),
  status: params.get(URL_KEYS.status) ?? '',
  warehouse: readPositiveIntegerString(params.get(URL_KEYS.warehouse)),
  location: readPositiveIntegerString(params.get(URL_KEYS.location)),
  sort: readLotStatusSort(params.get(URL_KEYS.sort)),
  inboundLotNo: (params.get(URL_KEYS.inboundLotNo) ?? '').trim(),
  inboundLot: readInboundLotParam(params.get(URL_KEYS.inboundLot)),
  /* 끈 것만 주소에 있다(`wipRemaining=false`) — 없으면 켬. */
  ...(params.get(URL_KEYS.wipRemaining) === 'false' ? { wipRemainingOnly: false } : {}),
});

/** 오늘(브라우저 시각 기준) — 「YYYY-MM-DD」. */
const localToday = (): string => {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** 기간을 주소에 적지 않았으면 시작일 · 종료일 모두 오늘이다(사용자 2026-11-02) — 들어오자마자 오늘 이력을 보인다. */
export const readHistoryFilters = (params: URLSearchParams): HistoryFilters => ({
  from: params.get(URL_KEYS.historyFrom) ?? localToday(),
  to: params.get(URL_KEYS.historyTo) ?? localToday(),
  actor: readPositiveIntegerString(params.get(URL_KEYS.historyActor)),
  lot: params.get(URL_KEYS.historyLot) ?? '',
});

/** 처음 연 이력 조건 — 주소에 아무것도 없을 때와 같다(기간은 오늘 · 오늘). 초기화가 되돌리는 값이다(C-6). */
export const initialHistoryFilters = (): HistoryFilters =>
  readHistoryFilters(new URLSearchParams());

export const readLotPage = (params: URLSearchParams): number =>
  readPositiveInteger(params.get(URL_KEYS.lotPage)) ?? FIRST_PAGE;

/** 한 쪽 LOT 수 — 고를 수 있는 값(20 · 50 · 100)만 받고, 없으면 서버 기본과 같은 50이다. */
/** 이 화면의 쪽 크기는 10 · 20 · 50건만 고른다(사용자 2026-10-30) — LOT 목록 · 변경 이력 · 상세 탭 표 모두. */
export const LOT_PAGE_SIZES = [10, 20, 50] as const;
export type LotPageSize = (typeof LOT_PAGE_SIZES)[number];
export const DEFAULT_LOT_PAGE_SIZE: LotPageSize = 20;
export const readLotPageSize = (params: URLSearchParams): LotPageSize =>
  LOT_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.lotPageSize)) ??
  DEFAULT_LOT_PAGE_SIZE;

/** 한 쪽 LOT 수를 바꾸면 첫 쪽으로 간다. */
export const withLotPageSize = (current: URLSearchParams, size: LotPageSize): URLSearchParams => {
  const next = new URLSearchParams(current);
  if (size === DEFAULT_LOT_PAGE_SIZE) next.delete(URL_KEYS.lotPageSize);
  else next.set(URL_KEYS.lotPageSize, String(size));
  next.delete(URL_KEYS.lotPage);
  return next;
};

export const readHistoryPage = (params: URLSearchParams): number =>
  readPositiveInteger(params.get(URL_KEYS.historyPage)) ?? FIRST_PAGE;

export const readSelectedLotId = (params: URLSearchParams): number | null =>
  readPositiveInteger(params.get(URL_KEYS.selectedLot));

/** 이 화면의 진입 주소(LOT 하나를 골라 연다) — 다른 화면이 「LOT 열기」로 건다(품질 승인 처리 #193). */
export const LOT_STATUS_SCREEN_PATH = '/quality/lot-status';
export const lotStatusEntryPath = (lotId: number): string =>
  `${LOT_STATUS_SCREEN_PATH}?${URL_KEYS.selectedLot}=${String(lotId)}`;

const setOrDelete = (params: URLSearchParams, key: string, value: string): void => {
  if (value === '') params.delete(key);
  else params.set(key, value);
};

const setPage = (params: URLSearchParams, key: string, page: number): void => {
  if (Number.isSafeInteger(page) && page > FIRST_PAGE) params.set(key, String(page));
  else params.delete(key);
};

export const toModeSearchParams = (current: URLSearchParams, mode: ScreenMode): URLSearchParams => {
  const next = new URLSearchParams(current);
  if (mode === 'history') next.set(URL_KEYS.mode, mode);
  else next.delete(URL_KEYS.mode);
  next.delete(URL_KEYS.selectedLot);
  return next;
};

export const toAppliedLotSearchParams = (
  current: URLSearchParams,
  filters: LotFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  setOrDelete(next, URL_KEYS.lotType, filters.lotType);
  setOrDelete(next, URL_KEYS.q, filters.q);
  setOrDelete(next, URL_KEYS.item, filters.item);
  setOrDelete(next, URL_KEYS.status, filters.status);
  setOrDelete(next, URL_KEYS.warehouse, filters.warehouse);
  setOrDelete(next, URL_KEYS.location, filters.location);
  setOrDelete(next, URL_KEYS.inboundLotNo, (filters.inboundLotNo ?? '').trim());
  setOrDelete(next, URL_KEYS.inboundLot, readInboundLotParam(filters.inboundLot ?? null));
  /* 피처 018 FR-017 — 반제품 유형에서 끈 것만 적는다. 켬(기본)과 다른 유형은 적지 않는다. */
  setOrDelete(
    next,
    URL_KEYS.wipRemaining,
    filters.lotType === WIP_LOT_TYPE && !isWipRemainingOnly(filters) ? 'false' : '',
  );
  if (filters.sort === DEFAULT_LOT_SORT) next.delete(URL_KEYS.sort);
  else next.set(URL_KEYS.sort, filters.sort);
  setPage(next, URL_KEYS.lotPage, page);
  next.delete(URL_KEYS.selectedLot);
  return next;
};

export const toAppliedHistorySearchParams = (
  current: URLSearchParams,
  filters: HistoryFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  setOrDelete(next, URL_KEYS.historyFrom, filters.from);
  setOrDelete(next, URL_KEYS.historyTo, filters.to);
  setOrDelete(next, URL_KEYS.historyActor, filters.actor);
  setOrDelete(next, URL_KEYS.historyLot, filters.lot);
  setPage(next, URL_KEYS.historyPage, page);
  return next;
};

export const withSelectedLot = (
  current: URLSearchParams,
  lotId: number | null,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  if (lotId !== null && Number.isSafeInteger(lotId) && lotId >= 1) {
    next.set(URL_KEYS.selectedLot, String(lotId));
  } else {
    next.delete(URL_KEYS.selectedLot);
  }
  return next;
};
