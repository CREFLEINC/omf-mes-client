import type { paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { EMPTY_PERIOD, isBusinessDate, type BusinessPeriod } from './business-period';
import type { SortKey } from './sort';
import type { TransactionRef } from './types';
import { DEFAULT_VIEW, type ViewAxis } from './view-axis';

/**
 * 조회 조건 — **주소가 정본이다.** 새로고침·뒤로가기·공유가 같은 결과를 내게 하려면
 * 화면 상태가 아니라 주소가 조건을 들고 있어야 한다.
 *
 * 값은 전부 문자열로 다룬다(잔액 0 포함만 참·거짓이다). 입력 도중의 상태를 숫자로 강제하면
 * 지우는 중간에 값이 튄다.
 *
 * **고르는 쪽의 키(`SELECTION_KEYS`)는 `toSearchParams`가 만들지 않는다.** 주소 키 수명
 * 표(계획 결정 4)의 1~5행이 그 한 가지로 함께 지켜진다 — `screen.tsx` 주석에 표가 있다.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

const t = messages.stockStatus;

export interface BalanceFilters {
  /**
   * 창고 번호. **화면이 필수로 둔다**(계획 결정 5).
   *
   * 계약은 창고를 강제하지 않는다 — 「창고·품목·LOT 중 적어도 하나」이며 현장 단말이 LOT만
   * 들고 들어오는 경로가 같은 API를 쓴다. **창고 필수는 이 화면의 규칙이지 계약의 규칙이 아니다.**
   */
  warehouse: string;
  item: string;
  lot: string;
  location: string;
  qualityStatus: string;
  inventoryStatus: string;
  ownership: string;
  /** 잔액이 0인 줄도 내릴지. 계약 기본값이 거짓이다. */
  includeZero: boolean;
  /**
   * 「처리 대기만」 — 처분 판정은 끝났지만 재등록 · 폐기 요청을 다 하지 않은 LOT 의 줄만(요청 `actionPendingOnly` ·
   * omf-all-around#375). 반품·클레임 바로가기가 켠 채로 연다.
   */
  pendingOnly: boolean;
  /**
   * 005 FR-035 — 입하 LOT 번호(정확 일치 · 요청 `inboundLotNo`). 계약이 범위 조건(창고 · 품목 · LOT 중 하나)으로
   * 인정해 **창고 없이 이것만으로 조회된다.**
   */
  inboundLotNo: string;
  /**
   * 005 FR-035 — 행의 입하 LOT 번호를 눌러 건 거르기(요청 `inboundLotId`). 주소 값은 `번호:입하 LOT 번호` 한 칸이다 —
   * 칩이 번호를 다시 부르지 않고 「입하 LOT {번호}」를 보이려고 둘을 함께 싣는다(고른 거래 `영업일:거래번호`와 같은 갈래).
   * 이것도 범위 조건이다.
   */
  inboundLot: string;
}

export const EMPTY_FILTERS: BalanceFilters = {
  warehouse: '',
  item: '',
  lot: '',
  location: '',
  qualityStatus: '',
  inventoryStatus: '',
  ownership: '',
  includeZero: false,
  pendingOnly: false,
  inboundLotNo: '',
  inboundLot: '',
};

/** 주소 키는 짧게 쓰고 계약 이름과 분리한다 — 주소는 사람이 읽고 고치는 자리다. */
const URL_KEYS = {
  warehouse: 'wh',
  item: 'item',
  lot: 'lot',
  location: 'loc',
  qualityStatus: 'qs',
  inventoryStatus: 'is',
  ownership: 'own',
  includeZero: 'zero',
  pendingOnly: 'pending',
  inboundLotNo: 'ilno',
  inboundLot: 'il',
} as const satisfies Record<keyof BalanceFilters, string>;

const VIEW_KEY = 'view';
const SORT_KEY = 'sort';
const PAGE_KEY = 'page';
const SIZE_KEY = 'size';

/**
 * **`toSearchParams`가 만들지 않는 키들.** 고르는 쪽이 덧붙인다(수명 표 6·9·10·11행).
 *
 * 이름을 한 곳에 모아 두는 이유: 만드는 자리(화면의 고르기·이력 조회 핸들러)와 읽는 자리
 * (아래 `read*`)가 서로 다른 파일에 있어, 문자열을 양쪽에 적으면 한쪽만 고쳐졌을 때
 * **주소에 심기는 키와 읽는 키가 달라진다** — 조회는 되는데 아무것도 안 걸린 것처럼 보인다.
 */
export const SELECTION_KEYS = {
  lot: 'sel',
  historyFrom: 'hfrom',
  historyTo: 'hto',
  historyPage: 'hpage',
  historySize: 'hsize',
  /** 이력 정렬 — 기본(영업일 내림차순)이면 적지 않는다(omf-all-around#379). */
  historySort: 'hsort',
  transaction: 'tx',
} as const;

/** 고른 거래의 주소 표기 — `영업일:거래번호`. 계약이 둘을 함께 식별자로 쓴다. */
const TRANSACTION_SEPARATOR = ':';

/**
 * **1 이상의 정수만.** `\d+`는 `0`을 통과시키는데 `0`은 어느 자원의 번호도 아니다 —
 * `?wh=0`이 창고 필수 세 겹(타입·`enabled`·잠긴 버튼)을 전부 지나 `warehouseId=0` 요청이
 * 나갔다. 세 겹이 막는 것은 「비어 있음」이지 「0」이 아니다.
 */
const POSITIVE_INTEGER = /^[1-9]\d*$/;

/**
 * 정수가 아닌 번호는 조건으로 받지 않는다. 그대로 `Number()`에 넘기면 `NaN`이 요청 URL에 실려
 * **조회 전체가 400으로 실패**하고, 사용자에게는 「조회가 늘 안 된다」로만 보인다.
 * 주소를 손으로 고친 경우가 이 자리다.
 */
const readNumberFilter = (raw: string): string => (POSITIVE_INTEGER.test(raw) ? raw : '');

export const readFilters = (params: URLSearchParams): BalanceFilters => ({
  warehouse: readNumberFilter(params.get(URL_KEYS.warehouse) ?? ''),
  item: readNumberFilter(params.get(URL_KEYS.item) ?? ''),
  lot: readNumberFilter(params.get(URL_KEYS.lot) ?? ''),
  location: readNumberFilter(params.get(URL_KEYS.location) ?? ''),
  /*
   * 코드값은 값 목록이 확정되지 않았다(omf-mes#64) — 형태를 판정하면 지어내는 것이 되므로
   * 서버가 준 값을 그대로 읽고 그대로 보낸다.
   */
  qualityStatus: params.get(URL_KEYS.qualityStatus) ?? '',
  inventoryStatus: params.get(URL_KEYS.inventoryStatus) ?? '',
  ownership: params.get(URL_KEYS.ownership) ?? '',
  /* 계약 기본값이 거짓이다. 참을 뜻하는 한 가지 표기만 켠 것으로 읽는다. */
  includeZero: params.get(URL_KEYS.includeZero) === 'true',
  pendingOnly: params.get(URL_KEYS.pendingOnly) === 'true',
  inboundLotNo: (params.get(URL_KEYS.inboundLotNo) ?? '').trim(),
  inboundLot: readInboundLotParam(params.get(URL_KEYS.inboundLot) ?? ''),
});

/** 행에서 고른 입하 LOT — 번호와 입하 LOT 번호. */
export interface InboundLotRef {
  inboundLotId: number;
  inboundLotNo: string;
}

const INBOUND_LOT_SEPARATOR = ':';

/** 고른 입하 LOT 을 주소 값으로 옮긴다. 읽는 쪽(`toInboundLotRef`)과 짝이다. */
export const toInboundLotParam = (ref: InboundLotRef): string =>
  `${String(ref.inboundLotId)}${INBOUND_LOT_SEPARATOR}${ref.inboundLotNo}`;

/** 주소 값 `번호:입하 LOT 번호` 를 읽는다. 번호가 1 이상 정수가 아니거나 입하 LOT 번호가 비면 `null`. */
export const toInboundLotRef = (raw: string): InboundLotRef | null => {
  const separator = raw.indexOf(INBOUND_LOT_SEPARATOR);

  if (separator < 0) return null;

  const id = raw.slice(0, separator);
  const no = raw.slice(separator + 1).trim();

  return POSITIVE_INTEGER.test(id) && no !== ''
    ? { inboundLotId: Number(id), inboundLotNo: no }
    : null;
};

/** 손으로 고친 주소의 깨진 값은 조건으로 받지 않는다 — `NaN` 이 요청에 실리면 조회 전체가 400 이다. */
const readInboundLotParam = (raw: string): string => {
  const ref = toInboundLotRef(raw);

  return ref === null ? '' : toInboundLotParam(ref);
};

/**
 * 조회할 범위가 있는가 — **창고, 또는 입하 LOT 조건**(005 FR-035). 창고 필수는 이 화면의 규칙이고, 입하 LOT 조건은 계약이
 * 범위 조건으로 인정해 그것만으로 조회된다(범위 안내 없음).
 */
export const hasScopeCondition = (filters: BalanceFilters): boolean =>
  readNumberFilter(filters.warehouse) !== '' ||
  filters.inboundLotNo.trim() !== '' ||
  toInboundLotRef(filters.inboundLot) !== null;

/**
 * 주소가 담은 조건을 **지금 뜻이 있는 조건**으로 읽는다.
 *
 * 이 화면에는 종속 관계가 둘 있고, 화면이 이미 그것을 선언해 두었다 —
 * **LOT은 품목에**(LOT을 번호 여러 개로 조회할 수단이 없어 품목이 범위를 정한다) ·
 * **위치는 창고에**(계약이 `warehouseId`를 필수로 요구한다) 매달린다.
 * 그런데 매달림이 「참조를 부를지」에만 걸려 있고 **조건 값 자체**에는 걸려 있지 않아,
 * 부모를 빼도 종속 조건이 남아 요청에 계속 실리고 칩은 「알 수 없음」으로 보였다.
 *
 * 「알 수 없음」은 이 저장소에서 뜻이 확정된 낱말이다 — 「이름 목록은 왔는데 그 안에 없다,
 * 즉 **값이 잘못됐다**」. 정상적으로 걸려 결과를 좁히고 있는 조건에 그 표를 붙이면
 * 사용자는 결과가 좁아진 이유를 알 수 없다(#47과 같은 갈래).
 *
 * **읽는 자리에서 판정한다** — 모르는 보기 값을 기본 보기로 읽는 것과 같은 갈래다. 제거 핸들러마다 흩어 놓으면
 * 주소 진입·뒤로가기처럼 핸들러를 거치지 않는 경로가 새고, 관계가 늘 때마다 손댈 곳이 는다.
 *
 * **주소는 고쳐 쓰지 않는다.** 부모를 다시 채우면 원하던 조건이 되살아나야 하고,
 * 「주소에 적힌 값과 읽는 값이 다를 수 있다」는 이 화면이 이미 쓰는 규칙이다.
 * 다만 조건 줄의 초안은 **읽은 값**에서 시작하므로, 화면에서 부모를 다시 고르고 조회하면
 * 뜻을 잃었던 종속 조건은 주소에서도 사라진다 — **어긋남이 쌓이지 않는다.**
 */
export const resolveFilters = (filters: BalanceFilters): BalanceFilters => ({
  ...filters,
  location: filters.warehouse === '' ? '' : filters.location,
  lot: filters.item === '' ? '' : filters.lot,
});

/** 주소가 담은 보기. 모르는 값의 처리는 `view-axis.ts`가 정한다. */
export const readViewParam = (params: URLSearchParams): string | null => params.get(VIEW_KEY);

/** 주소가 담은 정렬 열. 보기별 유효성 판정은 `sort.ts`가 한다. */
export const readSortParam = (params: URLSearchParams): string | null => params.get(SORT_KEY);

/** 주소가 가리키는 쪽. 이상한 값은 첫 쪽으로 본다 — 주소는 손으로 고쳐지는 자리다. */
export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(PAGE_KEY) ?? '';

  /* 정규식이 이미 1 이상만 통과시키므로 크기를 다시 묻지 않는다. */
  return POSITIVE_INTEGER.test(raw) ? Number(raw) : 1;
};

/** 목록 한 쪽 건수 기본 — 서버 기본값(50)이라 싣지 않는다. 주소에 적지 않는다. */
export const PAGE_SIZE = 50;

/** 고를 쪽 크기 — 품질 목록과 같은 10 · 20 · 50건(#360). */
export const LIST_PAGE_SIZES = [10, 20, 50] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

/** 쪽 크기. 고를 수 있는 값이 아니면 기본(50)으로 읽는다. */
export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(SIZE_KEY)) ?? PAGE_SIZE;

/**
 * 현황 관리 안의 재고실사 키(omf-all-around#393) — 고른 실사(`ct`)와 열린 상세 탭(`dtab=count`).
 *
 * `SELECTION_KEYS`와 따로 둔다 — 그쪽은 「고른 LOT이 사라지면 함께 뗀다」(수명 표 7행)는 묶음이라, 실사 키가 섞이면
 * LOT 하나가 사라질 때 보던 실사까지 풀린다. `toSearchParams`는 이 둘도 만들지 않는다 — 화면이 옮겨 싣는다.
 * 옛 재고실사 주소(`/logistics/stocktaking?ct=…`)도 같은 이름을 썼다 — 넘겨받을 때 그대로 읽힌다.
 */
export const COUNT_KEYS = {
  count: 'ct',
  tab: 'dtab',
} as const;

/** `dtab`의 값 — 「실사 이력」 탭. 다른 탭은 주소에 적지 않는다(처음 열리는 탭은 재고 정보). */
export const COUNT_TAB = 'count';

export const readCountId = (params: URLSearchParams): number | null => {
  const raw = readNumberFilter(params.get(COUNT_KEYS.count) ?? '');

  return raw === '' ? null : Number(raw);
};

/**
 * 고른 LOT의 번호. **잔액 요청에 실리지 않는다** — LOT 상세 경로의 조각으로만 쓴다.
 *
 * 주소에 두는 이유는 새로고침·뒤로가기·공유가 같은 LOT을 열어야 하기 때문이다.
 * 만드는 자리는 화면의 고르기 핸들러 하나뿐이다 — `toSearchParams`가 이 키를 만들지 않는 것이
 * 수명 표 1~5행을 함께 지킨다.
 */
export const readSelectedLotId = (params: URLSearchParams): number | null => {
  const raw = params.get(SELECTION_KEYS.lot) ?? '';

  /* 조건 번호와 같은 잣대다 — `0`은 어느 LOT의 번호도 아니라 `/trace/lots/0`을 부르게 된다. */
  return POSITIVE_INTEGER.test(raw) ? Number(raw) : null;
};

/**
 * 주소가 담은 수불 이력의 영업일 범위. **읽기만 하고 판정하지 않는다** —
 * 성한 기간인지는 `business-period.ts`가 한 곳에서 정하고, 그 판정이 곧 사용자에게 낼
 * 사유가 된다. 여기서 걸러 내면 「왜 조회가 안 되는가」를 말할 근거가 사라진다.
 */
export const readHistoryPeriod = (params: URLSearchParams): BusinessPeriod => ({
  from: params.get(SELECTION_KEYS.historyFrom) ?? EMPTY_PERIOD.from,
  to: params.get(SELECTION_KEYS.historyTo) ?? EMPTY_PERIOD.to,
});

/** 수불 이력이 보고 있는 쪽. 잔액 목록의 쪽과 **따로 센다** — 서로 다른 조회다. */
export const readHistoryPage = (params: URLSearchParams): number => {
  const raw = params.get(SELECTION_KEYS.historyPage) ?? '';

  return POSITIVE_INTEGER.test(raw) ? Number(raw) : 1;
};

/** 수불 이력 쪽 크기 — 잔액 목록과 따로 고른다. 고를 수 있는 값이 아니면 기본(50)이다(#360). */
export const readHistoryPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(SELECTION_KEYS.historySize)) ??
  PAGE_SIZE;

/**
 * 고른 거래. **영업일과 번호가 둘 다 성해야 한다** — 계약이 둘을 함께 경로 조각으로 받아
 * 한쪽만으로는 부를 수 없다. 주소는 손으로 고쳐지는 자리라 여기서 막지 않으면
 * `/inventory/transactions/undefined/0` 같은 요청이 나간다.
 */
export const readSelectedTransaction = (params: URLSearchParams): TransactionRef | null => {
  const raw = params.get(SELECTION_KEYS.transaction) ?? '';
  const separator = raw.indexOf(TRANSACTION_SEPARATOR);

  if (separator < 0) return null;

  const businessDate = raw.slice(0, separator);
  const transactionId = raw.slice(separator + 1);

  if (!isBusinessDate(businessDate)) return null;
  if (!POSITIVE_INTEGER.test(transactionId)) return null;

  return { businessDate, transactionId: Number(transactionId) };
};

/** 고른 거래를 주소 값으로 옮긴다. 읽는 쪽(`readSelectedTransaction`)과 짝이다. */
export const toTransactionParam = (ref: TransactionRef): string =>
  `${ref.businessDate}${TRANSACTION_SEPARATOR}${String(ref.transactionId)}`;

/**
 * 보기·조건·정렬·쪽 전체를 주소로 옮긴다. **빈 조건은 키 자체를 두지 않는다** —
 * 주소가 조건을 그대로 드러내야 무엇으로 조회했는지 읽을 수 있다.
 *
 * **기본값은 적지 않는다** — 기본 보기(품목별) · 첫 쪽 · 정렬 없음 · 잔액 0 미포함.
 * 기본값을 주소에 적으면 같은 화면의 주소가 두 가지가 된다.
 *
 * **`SELECTION_KEYS`의 다섯을 만들지 않는다.** 보기·조건·정렬·쪽이 바뀌면 고른 LOT이
 * 새 결과에 없을 수 있어 함께 비워져야 하고, 고르는 쪽만 이 결과에 덧붙인다(수명 표 1~5행).
 * 이력 기간·쪽·고른 거래도 고른 LOT에 매달린 값이라 같이 사라진다.
 */
export const toSearchParams = (
  view: ViewAxis,
  filters: BalanceFilters,
  sort: SortKey | null,
  page: number,
  /** 고른 쪽 크기 — 기본(50)이면 적지 않는다. */
  size: number = PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [URL_KEYS.warehouse, readNumberFilter(filters.warehouse)],
    [URL_KEYS.item, readNumberFilter(filters.item)],
    [URL_KEYS.lot, readNumberFilter(filters.lot)],
    [URL_KEYS.location, readNumberFilter(filters.location)],
    [URL_KEYS.qualityStatus, filters.qualityStatus],
    [URL_KEYS.inventoryStatus, filters.inventoryStatus],
    [URL_KEYS.ownership, filters.ownership],
    [URL_KEYS.inboundLotNo, filters.inboundLotNo.trim()],
    [URL_KEYS.inboundLot, readInboundLotParam(filters.inboundLot)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (filters.includeZero) next.set(URL_KEYS.includeZero, 'true');
  if (filters.pendingOnly) next.set(URL_KEYS.pendingOnly, 'true');
  if (view !== DEFAULT_VIEW) next.set(VIEW_KEY, view);
  if (sort !== null) next.set(SORT_KEY, sort);
  if (page > 1) next.set(PAGE_KEY, String(page));
  if (size !== PAGE_SIZE) next.set(SIZE_KEY, String(size));

  return next;
};

/** 계약이 쓰는 쿼리 이름. 네 번호만 숫자로 보낸다 — 계약이 정수를 요구한다. */
type BalanceQueryParams = NonNullable<paths['/inventory/balances']['get']['parameters']['query']>;

export interface BalanceFilterQuery {
  warehouseId?: number;
  itemId?: number;
  lotId?: number;
  locationId?: number;
  qualityStatusCode?: string;
  /** 재고 상태는 계약이 네 값으로 닫았다(코드 사전 2026-09-03). 선택지는 서버 코드값이다 */
  inventoryStatusCode?: BalanceQueryParams['inventoryStatusCode'];
  ownershipTypeCode?: string;
  includeZero?: true;
  actionPendingOnly?: true;
  /** 005 FR-035 — 입하 LOT(행에서 고른 것) · 입하 LOT 번호(조건 칸). */
  inboundLotId?: number;
  inboundLotNo?: string;
}

export const toBalanceFilterQuery = (filters: BalanceFilters): BalanceFilterQuery => {
  const warehouse = readNumberFilter(filters.warehouse);
  const item = readNumberFilter(filters.item);
  const lot = readNumberFilter(filters.lot);
  const location = readNumberFilter(filters.location);
  const inboundLot = toInboundLotRef(filters.inboundLot);
  const inboundLotNo = filters.inboundLotNo.trim();

  return {
    ...(warehouse === '' ? {} : { warehouseId: Number(warehouse) }),
    ...(item === '' ? {} : { itemId: Number(item) }),
    ...(lot === '' ? {} : { lotId: Number(lot) }),
    ...(location === '' ? {} : { locationId: Number(location) }),
    ...(filters.qualityStatus === '' ? {} : { qualityStatusCode: filters.qualityStatus }),
    ...(filters.inventoryStatus === ''
      ? {}
      : {
          inventoryStatusCode: filters.inventoryStatus as BalanceQueryParams['inventoryStatusCode'],
        }),
    ...(filters.ownership === '' ? {} : { ownershipTypeCode: filters.ownership }),
    /* 계약 기본값이 거짓이라 꺼진 상태를 실을 이유가 없다. */
    ...(filters.includeZero ? { includeZero: true as const } : {}),
    ...(filters.pendingOnly ? { actionPendingOnly: true as const } : {}),
    ...(inboundLot === null ? {} : { inboundLotId: inboundLot.inboundLotId }),
    ...(inboundLotNo === '' ? {} : { inboundLotNo }),
  };
};

export interface FilterChip {
  key: keyof BalanceFilters;
  label: string;
  /** 제거 버튼의 접근 이름. 「제거」가 여덟이면 어느 조건을 푸는 것인지 알 수 없다. */
  removeLabel: string;
}

/**
 * 참조 조건의 표시 이름. **화면이 이름으로 풀어 넘긴다.**
 *
 * 이 모듈이 번호를 문구로 바꾸지 않는 것이 #44를 구조로 막는 형태다 —
 * 내부 번호를 문자열로 만드는 자리가 아예 없으면 그 값이 화면에 샐 경로도 없다.
 */
export interface FilterChipNames {
  warehouse: string;
  item: string;
  lot: string;
  location: string;
  /** 고른 코드의 이름(서버 코드 목록 · omf-all-around#360). 없으면 코드 그대로. */
  qualityStatus?: string;
  inventoryStatus?: string;
  ownership?: string;
}

/** 적용된 조건마다 칩 하나. 순서는 조건 줄의 컨트롤 순서와 같다. */
export const toFilterChips = (filters: BalanceFilters, names: FilterChipNames): FilterChip[] => {
  const candidates: FilterChip[] = [
    {
      key: 'warehouse',
      label: t.filters.chipWarehouse(names.warehouse),
      removeLabel: t.filters.chipRemoveWarehouse,
    },
    {
      key: 'item',
      label: t.filters.chipItem(names.item),
      removeLabel: t.filters.chipRemoveItem,
    },
    { key: 'lot', label: t.filters.chipLot(names.lot), removeLabel: t.filters.chipRemoveLot },
    {
      key: 'location',
      label: t.filters.chipLocation(names.location),
      removeLabel: t.filters.chipRemoveLocation,
    },
    {
      key: 'qualityStatus',
      label: t.filters.chipQualityStatus(names.qualityStatus ?? filters.qualityStatus),
      removeLabel: t.filters.chipRemoveQualityStatus,
    },
    {
      key: 'inventoryStatus',
      label: t.filters.chipInventoryStatus(names.inventoryStatus ?? filters.inventoryStatus),
      removeLabel: t.filters.chipRemoveInventoryStatus,
    },
    {
      key: 'ownership',
      label: t.filters.chipOwnership(names.ownership ?? filters.ownership),
      removeLabel: t.filters.chipRemoveOwnership,
    },
    {
      key: 'includeZero',
      label: t.filters.chipIncludeZero,
      removeLabel: t.filters.chipRemoveIncludeZero,
    },
    {
      key: 'pendingOnly',
      label: t.filters.chipPendingOnly,
      removeLabel: t.filters.chipRemovePendingOnly,
    },
    {
      key: 'inboundLotNo',
      label: t.filters.chipInboundLotNo(filters.inboundLotNo),
      removeLabel: t.filters.chipRemoveInboundLotNo,
    },
    {
      key: 'inboundLot',
      label: t.filters.chipInboundLot(toInboundLotRef(filters.inboundLot)?.inboundLotNo ?? ''),
      removeLabel: t.filters.chipRemoveInboundLot,
    },
  ];

  return candidates.filter((chip) => isFilterSet(filters, chip.key));
};

/**
 * 조건이 걸려 있는가. 참·거짓 조건과 문자열 조건의 「비어 있음」이 다르다.
 *
 * **칩을 고르는 데만 쓴다.** 형제 슬라이스에는 「조건이 하나라도 걸렸는가」를 묻는 짝
 * (`hasAnyFilter`)이 있으나 이 화면에는 쓸 자리가 없다 — 빈 상태 세 갈래를 가르는 것은
 * `hasQuery`(창고 유무)와 `isBeyondLast`이고 조건 전체가 아니다. 없는 자리에 두면
 * 검사 범위가 실제보다 넓어 보인다.
 */
const isFilterSet = (filters: BalanceFilters, key: keyof BalanceFilters): boolean => {
  const value = filters[key];

  return typeof value === 'boolean' ? value : value !== '';
};
