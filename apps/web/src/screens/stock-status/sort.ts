import type { SortState } from '@crefle/web-ui';

import type { ViewAxis } from './view-axis';

/**
 * 정렬 — **서버가 하고, 열과 방향을 함께 보낸다**(`sort=열,asc|desc` · omf-all-around#379).
 *
 * W-01-09(`inbound-schedule`)와 **정반대 규칙**이다. 그 화면은 계약에 정렬 파라미터가 없어
 * 표가 현재 쪽 안에서 스스로 정렬했고, 이 화면은 계약의 `sort`가 전체 결과를 정렬해
 * 쪽을 다시 나눠 준다. 그래서 정렬을 바꾸면 쪽이 첫 쪽으로 되돌아간다. **베끼면 틀린다.**
 *
 * 머리글은 디자인 시스템 `Table` 그대로 「없음 → 오름차순 → 내림차순 → 없음」으로 돈다. 방향을 늘
 * 실어 보내 표기와 실제 순서가 어긋나지 않는다(열만 보내면 수량 · 최근 거래는 서버가 내림차순으로 정렬한다).
 *
 * 순수 함수만 둔다. 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

/** 계약의 정렬 열 중 이 화면이 여는 것. 이 밖의 값을 보내면 400이다. */
export const CONTRACT_SORT_KEYS = [
  'itemCode',
  'lotNo',
  'locationCode',
  'onHandQty',
  'availableQty',
  'lastTransactionAt',
] as const;

/** 정렬할 수 있는 열. */
export type SortColumn = (typeof CONTRACT_SORT_KEYS)[number];

/** 주소와 요청에 싣는 정렬 값 — 열과 방향. */
export type SortKey = `${SortColumn},${'asc' | 'desc'}`;

/**
 * 보기마다 정렬을 열 수 있는 열.
 *
 * **계약 열거값 ∩ 그 보기의 표에 실제로 있는 열**이다(이슈 #21 §6 「임의 열 정렬을 열지 마세요」).
 * 순서는 표의 열 순서와 같다 — 다르면 정렬 가능한 열을 눈으로 찾을 때 순서가 어긋난다.
 *
 * 수량 두 열과 최근 거래는 세 보기가 공유한다. 축 열은 보기마다 다르다 —
 * 품목별에는 LOT·위치 열이 없고, LOT별에는 위치 열이 없고, 위치별에는 LOT 열이 없다.
 */
const SORTABLE_KEYS: Record<ViewAxis, readonly SortColumn[]> = {
  item: ['itemCode', 'onHandQty', 'availableQty', 'lastTransactionAt'],
  lot: ['itemCode', 'lotNo', 'onHandQty', 'availableQty', 'lastTransactionAt'],
  location: ['locationCode', 'itemCode', 'onHandQty', 'availableQty', 'lastTransactionAt'],
};

export const sortableKeysOf = (view: ViewAxis): readonly SortColumn[] => SORTABLE_KEYS[view];

/**
 * 그 보기의 기본 정렬 — 축 열 오름차순. 보기를 오갈 때 순서가 튀지 않게 품목별 · LOT별은 품목코드,
 * 위치별은 위치다. **언제나 `sortableKeysOf`에 든 열이다** — 아니면 사용자가 그 정렬을 풀 수단이 화면에 없다.
 */
export const defaultSortKey = (view: ViewAxis): SortKey => {
  switch (view) {
    case 'item':
    case 'lot':
      return 'itemCode,asc';
    case 'location':
      return 'locationCode,asc';
  }
};

const isSortableIn = (value: string, view: ViewAxis): value is SortColumn =>
  (sortableKeysOf(view) as readonly string[]).includes(value);

/**
 * 주소가 담은 정렬. **없으면 정렬하지 않는다** — 「해제」한 상태를 주소로 나타낼 수 있어야 한다.
 *
 * 방향 없는 옛 주소(`sort=itemCode`)는 오름차순으로 읽는다. 계약 열이어도 **그 보기의 열이 아니면 버린다** —
 * 정렬 표시가 어디에도 나타나지 않는 상태가 된다.
 */
export const readSortKey = (raw: string | null, view: ViewAxis): SortKey | null => {
  const [column = '', direction = 'asc', ...rest] = (raw ?? '').split(',');
  if (rest.length > 0 || (direction !== 'asc' && direction !== 'desc')) return null;

  return isSortableIn(column, view) ? `${column},${direction}` : null;
};

/** 머리글을 눌렀을 때의 다음 정렬 — 표가 돌린 상태(없음 → 오름 → 내림 → 없음)를 그대로 따른다. */
export const nextSortKey = (
  _current: SortKey | null,
  next: SortState | null,
  view: ViewAxis,
): SortKey | null => {
  if (next === null || !isSortableIn(next.key, view)) return null;

  return `${next.key},${next.direction === 'descending' ? 'desc' : 'asc'}`;
};

/** 표에 넘기는 제어 정렬 상태. */
export const toSortState = (key: SortKey | HistorySortKey | null): SortState | null => {
  if (key === null) return null;
  const [column = '', direction] = key.split(',');

  return { key: column, direction: direction === 'desc' ? 'descending' : 'ascending' };
};

/** 계약이 받는 정렬 — 열과 방향을 함께 싣는다. */
export interface SortQuery {
  sort?: SortKey;
}

export const toSortQuery = (key: SortKey | null): SortQuery => (key === null ? {} : { sort: key });

/**
 * 수불 이력 정렬 — 영업일 · 발생 일시(omf-all-around#379). 서버가 늘 정렬하므로(기본: 영업일 내림차순 · 최신 먼저)
 * 「정렬 없음」 상태가 없다 — 같은 열을 다시 누르면 내림 ↔ 오름만 오간다.
 */
export const HISTORY_SORT_COLUMNS = ['businessDate', 'occurredAt'] as const;
export type HistorySortColumn = (typeof HISTORY_SORT_COLUMNS)[number];
export type HistorySortKey = `${HistorySortColumn},${'asc' | 'desc'}`;

export const DEFAULT_HISTORY_SORT: HistorySortKey = 'businessDate,desc';

const isHistoryColumn = (value: string): value is HistorySortColumn =>
  (HISTORY_SORT_COLUMNS as readonly string[]).includes(value);

/** 주소의 이력 정렬. 없거나 이상하면 기본(영업일 내림차순)이다. */
export const readHistorySortKey = (raw: string | null): HistorySortKey => {
  const [column = '', direction = '', ...rest] = (raw ?? '').split(',');
  if (rest.length > 0 || !isHistoryColumn(column)) return DEFAULT_HISTORY_SORT;
  if (direction !== 'asc' && direction !== 'desc') return DEFAULT_HISTORY_SORT;

  return `${column},${direction}`;
};

/**
 * 머리글을 눌렀을 때. 표는 내림차순 다음을 「없음」으로 알리는데, 이력은 늘 정렬되어 있으므로 그 열의
 * 오름차순으로 돌린다.
 */
export const nextHistorySortKey = (
  current: HistorySortKey,
  next: SortState | null,
): HistorySortKey => {
  if (next === null) return `${current.split(',')[0] as HistorySortColumn},asc`;
  if (!isHistoryColumn(next.key)) return current;

  return `${next.key},${next.direction === 'descending' ? 'desc' : 'asc'}`;
};
