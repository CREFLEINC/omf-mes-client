import {
  defaultPeriod,
  isPeriodDate,
  periodLockReason,
  type PeriodInput,
  resolvePeriod,
} from './period';
import { parseSort, type SortState, toSortParam } from './sort';

export interface ProgressFilters extends PeriodInput {
  productionLineId: string;
  statusCode: string;
  /** 공정. 계약의 `processId`다 — 서버가 Routing 공정을 거쳐 잇는다. */
  processId: string;
  /** W/O 번호 검색. 계약의 `q`다. */
  keyword: string;
  /** 품목코드(· 이름) 검색. 계약의 `itemQ`다(omf-mes-server#1232). */
  itemQ: string;
  /** 계획 교대. 계약의 `plannedShiftId`다(omf-mes-server#1232). */
  shiftId: string;
  /** 취소 W/O 를 넣는가 — 기본은 뺀다(사용자 지시 2026-12-03 「취소 건은 체크박스로, 기본 미포함」). 주소 `cancel=1`. */
  includeCancelled: boolean;
  /**
   * 품목코드에 맞는 품목의 BOM 하위 품목(모든 단계) W/O 도 넣는가. 계약의 `includeBomChildren`(omf-mes-server#1252).
   * 품목코드가 비면 뜻이 없어 늘 거짓이다. 주소 `bom=1`.
   */
  includeBomChildren: boolean;
}

/** 취소 상태 코드 — 「취소 포함」을 끄면 이 상태만 빼고 조회한다. */
export const CANCELLED_STATUS = 'CANCELLED';

/** 보기 — 같은 조회 결과를 표로 보거나 날짜 축 일정으로 본다. */
export type ProgressView = 'table' | 'timeline';

/** 스펙 레이아웃이 「128건 중 1–50」으로 적었다. */
export const PAGE_SIZE = 50;

export interface ProgressListQuery {
  plannedStartFrom: string;
  plannedStartTo: string;
  productionLineId?: number;
  statusCode?: string;
  processId?: number;
  q?: string;
  itemQ?: string;
  includeBomChildren?: true;
  plannedShiftId?: number;
  sort: ReturnType<typeof toSortParam>;
  page?: number;
  size: number;
  /** 실적 누계를 함께 받는다 — 목록의 양품·불량·달성률이 여기서 온다. */
  withProgress: true;
  /** 요약 집계를 함께 받는다 — 조건 전체 기준이고 목록과 같은 트랜잭션에서 온다. */
  withSummary: true;
}

/**
 * 상태 칩의 건수만 묻는 조회 — 걸린 조건에서 **상태만 뺀** 것이다.
 *
 * 상태를 고른 채로 받은 요약은 그 상태 하나만 세어 온다. 다른 상태 칩의 건수를 지우지 않으려면
 * 상태 없는 요약을 한 번 더 받아야 한다. 줄은 필요 없어 한 건만 받는다.
 */
export interface StatusCountQuery {
  plannedStartFrom: string;
  plannedStartTo: string;
  productionLineId?: number;
  processId?: number;
  q?: string;
  itemQ?: string;
  includeBomChildren?: true;
  plannedShiftId?: number;
  /** 취소를 뺄 때만 — 취소 아닌 상태들을 쉼표로 묶는다. */
  statusCode?: string;
  size: 1;
  withSummary: true;
}

const KEYS = {
  from: 'from',
  to: 'to',
  productionLineId: 'line',
  statusCode: 'st',
  processId: 'proc',
  keyword: 'q',
  itemQ: 'item',
  shiftId: 'shift',
  includeCancelled: 'cancel',
  includeBomChildren: 'bom',
  sort: 'sort',
  page: 'page',
  selected: 'workOrderId',
  view: 'view',
} as const;

/**
 * 이 화면의 정식 주소. 라우트에 등록된 값과 **같아야 한다** — 라우트 감지기가 그것을 고정한다.
 *
 * 화면 슬라이스는 `routes/`를 참조할 수 없으므로(의존 방향) 값을 여기 둔다.
 */
export const WORK_ORDER_PROGRESS_PATH = '/production/work-order-progress';

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifier = (raw: string): boolean => {
  const parsed = Number(raw);
  return POSITIVE_INTEGER.test(raw) && Number.isSafeInteger(parsed) && parsed >= 1;
};

const identifierOf = (raw: string | null): string => {
  const value = raw?.trim() ?? '';
  return isIdentifier(value) ? value : '';
};

const dateOf = (value: string | null): string => {
  const date = value?.trim() ?? '';
  return isPeriodDate(date) ? date : '';
};

/**
 * 주소에서 조회 조건을 읽는다.
 *
 * 기간이 비었거나 쓸 수 없는 값이면 **기본 기간(오늘 앞뒤 14일)으로 되돌린다** — L-3이 기간을 비울 수 없게 하므로
 * 「조건 없는 조회」라는 상태를 만들지 않는다. `today`를 밖에서 받는 이유는 감지기가 실행하는
 * 날에 따라 결과가 달라지지 않게 하기 위해서다.
 */
export const readFilters = (params: URLSearchParams, today: Date): ProgressFilters => {
  const from = dateOf(params.get(KEYS.from));
  const to = dateOf(params.get(KEYS.to));
  const fallback = defaultPeriod(today);
  const period = periodLockReason({ from, to }) === null ? { from, to } : fallback;
  const itemQ = params.get(KEYS.itemQ)?.trim() ?? '';

  return {
    ...period,
    productionLineId: identifierOf(params.get(KEYS.productionLineId)),
    statusCode: params.get(KEYS.statusCode)?.trim() ?? '',
    processId: identifierOf(params.get(KEYS.processId)),
    keyword: params.get(KEYS.keyword)?.trim() ?? '',
    itemQ,
    shiftId: identifierOf(params.get(KEYS.shiftId)),
    includeCancelled: params.get(KEYS.includeCancelled) === '1',
    includeBomChildren: itemQ !== '' && params.get(KEYS.includeBomChildren) === '1',
  };
};

/** 주소의 보기. 적히지 않았거나 모르는 값이면 표다. */
export const readView = (params: URLSearchParams): ProgressView =>
  params.get(KEYS.view) === 'timeline' ? 'timeline' : 'table';

export const readSort = (params: URLSearchParams, period: PeriodInput): SortState =>
  parseSort(params.get(KEYS.sort), period);

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(KEYS.page) ?? '';
  return isIdentifier(raw) ? Number(raw) : 1;
};

/** 고른 W/O — 상세를 여는 키. 값이 식별자가 아니면 고른 것이 없는 상태로 둔다. */
export const readSelectedWorkOrderId = (params: URLSearchParams): number | null => {
  const raw = identifierOf(params.get(KEYS.selected));
  return raw === '' ? null : Number(raw);
};

const optionalNumber = (raw: string): number | undefined => (raw === '' ? undefined : Number(raw));

const optionalText = (raw: string): string | undefined => (raw === '' ? undefined : raw);

/** 「BOM 하위 품목 포함」이 걸렸는가 — 품목코드가 비면 서버도 무시하므로 걸지 않는다. */
export const hasBomChildren = (
  filters: Pick<ProgressFilters, 'itemQ' | 'includeBomChildren'>,
): boolean => filters.includeBomChildren && filters.itemQ.trim() !== '';

/** 상태를 뺀 나머지 조건 — 목록 조회와 상태 칩 건수 조회가 함께 쓴다. */
const scopeOf = (
  filters: ProgressFilters,
): Pick<
  ProgressListQuery,
  'productionLineId' | 'processId' | 'q' | 'itemQ' | 'includeBomChildren' | 'plannedShiftId'
> => ({
  ...(optionalNumber(filters.productionLineId) === undefined
    ? {}
    : { productionLineId: Number(filters.productionLineId) }),
  ...(optionalNumber(filters.processId) === undefined
    ? {}
    : { processId: Number(filters.processId) }),
  ...(optionalText(filters.keyword) === undefined ? {} : { q: filters.keyword }),
  ...(optionalText(filters.itemQ) === undefined ? {} : { itemQ: filters.itemQ }),
  ...(hasBomChildren(filters) ? { includeBomChildren: true as const } : {}),
  ...(optionalNumber(filters.shiftId) === undefined
    ? {}
    : { plannedShiftId: Number(filters.shiftId) }),
});

/** 취소를 빼고 조회하는가 — 「취소 포함」을 껐고, 취소 칩을 고른 것이 아닐 때. */
const excludesCancelled = (filters: ProgressFilters): boolean =>
  !filters.includeCancelled && filters.statusCode !== CANCELLED_STATUS;

/**
 * 취소를 뺀 상태 조건 — 마스터의 상태 가운데 취소만 빼고 쉼표로 묶는다(서버 `statusCode` 는 여러 값을 받는다).
 *
 * - `undefined` 상태를 걸지 않는다(취소 포함 · 마스터에 취소가 없음 · 상태 선택지를 받지 못함).
 * - `null` 아직 정할 수 없다 — 상태 선택지를 받는 중. 그 사이 취소가 섞인 목록이 번쩍 보이지 않게 조회를 미룬다.
 *
 * ⚠ 마스터에 없는 상태 코드의 W/O 는 「취소 포함」을 꺼 두면 빠진다 — 서버에 「이 상태만 빼기」 조건이 없어 남길 상태를 적어 보낸다.
 */
const withoutCancelled = (statusCodes: readonly string[] | null): string | undefined | null => {
  if (statusCodes === null) return null;
  const kept = statusCodes.filter((code) => code !== CANCELLED_STATUS);
  return kept.length === 0 || kept.length === statusCodes.length ? undefined : kept.join(',');
};

/**
 * 서버로 보낼 조회 조건. **기간이 막히면 `null`** — 막았는데 요청이 나가는 상태를 만들지 않는다.
 * 「취소 포함」을 껐는데 상태 선택지를 아직 받는 중이어도 `null` 이다.
 */
export const toProgressListQuery = (
  filters: ProgressFilters,
  sort: SortState,
  page: number,
  offsetMinutes: number,
  /** 고른 쪽 크기(10 · 20 · 50 · #360) — 주지 않으면 종전대로 50. */
  size: number = PAGE_SIZE,
  /** 마스터의 상태 코드(취소를 빼는 데 쓴다). `null` 은 받는 중. 주지 않으면 빼지 않는다. */
  statusCodes: readonly string[] | null = [],
): ProgressListQuery | null => {
  const period = resolvePeriod(filters, offsetMinutes);
  if (period.kind !== 'ready') return null;
  const statusCode =
    optionalText(filters.statusCode) ??
    (excludesCancelled(filters) ? withoutCancelled(statusCodes) : undefined);
  if (statusCode === null) return null;

  return {
    plannedStartFrom: period.bounds.from,
    plannedStartTo: period.bounds.to,
    ...scopeOf(filters),
    ...(statusCode === undefined ? {} : { statusCode }),
    sort: toSortParam(sort, filters),
    ...(page > 1 ? { page } : {}),
    size,
    withProgress: true,
    withSummary: true,
  };
};

/**
 * 상태 칩 건수 조회. **상태를 고르지 않았으면 `null`** — 그때는 목록의 요약이 이미 상태 전체를 센 것이라
 * 다시 묻지 않는다. 기간이 막혔을 때도 `null`. 「취소 포함」을 껐으면 취소를 뺀 상태들로 센다 — 취소 칩이 숨는다.
 */
export const toStatusCountQuery = (
  filters: ProgressFilters,
  offsetMinutes: number,
  statusCodes: readonly string[] | null = [],
): StatusCountQuery | null => {
  if (filters.statusCode === '') return null;

  const period = resolvePeriod(filters, offsetMinutes);
  if (period.kind !== 'ready') return null;
  const statusCode = excludesCancelled(filters) ? withoutCancelled(statusCodes) : undefined;
  if (statusCode === null) return null;

  return {
    plannedStartFrom: period.bounds.from,
    plannedStartTo: period.bounds.to,
    ...scopeOf(filters),
    ...(statusCode === undefined ? {} : { statusCode }),
    size: 1,
    withSummary: true,
  };
};

const replace = (params: URLSearchParams, key: string, value: string): void => {
  if (value === '') params.delete(key);
  else params.set(key, value);
};

export const toAppliedSearchParams = (
  current: URLSearchParams,
  filters: ProgressFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.from, dateOf(filters.from));
  replace(next, KEYS.to, dateOf(filters.to));
  replace(next, KEYS.productionLineId, filters.productionLineId.trim());
  replace(next, KEYS.statusCode, filters.statusCode.trim());
  replace(next, KEYS.processId, filters.processId.trim());
  replace(next, KEYS.keyword, filters.keyword.trim());
  replace(next, KEYS.itemQ, filters.itemQ.trim());
  replace(next, KEYS.shiftId, filters.shiftId.trim());
  replace(next, KEYS.includeCancelled, filters.includeCancelled ? '1' : '');
  replace(next, KEYS.includeBomChildren, hasBomChildren(filters) ? '1' : '');
  replace(next, KEYS.page, page > 1 ? String(page) : '');
  // 조건이 바뀌면 앞서 고른 W/O는 목록에 없을 수 있다 — 고른 것을 지우고 다시 고르게 한다.
  next.delete(KEYS.selected);

  return next;
};

/**
 * 기간만 주소에 적는다 — 다른 것은 건드리지 않는다.
 *
 * 주소에 기간이 없이 들어온 첫 화면에서 쓴다. ⛔ **조회를 다시 거는 것이 아니다** — 그래서
 * 쪽도, 고른 W/O 도 비우지 않는다. `?workOrderId=…` 만 담긴 링크를 받아 들어온 사용자에게서
 * **선택을 빼앗지 않으려는 것이다.**
 */
export const withPeriod = (current: URLSearchParams, period: PeriodInput): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.from, dateOf(period.from));
  replace(next, KEYS.to, dateOf(period.to));

  return next;
};

export const withSort = (current: URLSearchParams, sort: SortState): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.sort, `${sort.key},${sort.direction}`);
  // 순서가 바뀌면 2쪽의 내용이 달라진다 — 첫 쪽으로 되돌린다.
  next.delete(KEYS.page);

  return next;
};

/**
 * 보기를 바꾼다. 표는 기본이라 적지 않는다.
 *
 * 일정 보기는 계획 시작 순으로 다시 받으므로 쪽의 내용이 달라진다 — 첫 쪽으로 되돌린다. 고른 W/O 는 그대로 둔다.
 */
export const withView = (current: URLSearchParams, view: ProgressView): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.view, view === 'timeline' ? 'timeline' : '');
  next.delete(KEYS.page);

  return next;
};

export const withPage = (current: URLSearchParams, page: number): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.page, page > 1 ? String(page) : '');
  return next;
};

/** 이 화면의 진입 주소(W/O 하나를 골라 연다) — 다른 화면이 「작업지시 열기」로 건다(품질 승인 처리 #193). */
export const WORK_ORDER_PROGRESS_SCREEN_PATH = '/production/work-order-progress';
export const workOrderProgressEntryPath = (workOrderId: number): string =>
  `${WORK_ORDER_PROGRESS_SCREEN_PATH}?${KEYS.selected}=${String(workOrderId)}`;

export const withSelectedWorkOrder = (
  current: URLSearchParams,
  workOrderId: number | null,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.selected, workOrderId === null ? '' : String(workOrderId));
  return next;
};
