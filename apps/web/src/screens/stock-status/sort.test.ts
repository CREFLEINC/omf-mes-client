import { describe, expect, it } from 'vitest';

import {
  CONTRACT_SORT_KEYS,
  DEFAULT_HISTORY_SORT,
  defaultSortKey,
  nextHistorySortKey,
  nextSortKey,
  readHistorySortKey,
  readSortKey,
  sortableKeysOf,
  toSortQuery,
  toSortState,
} from './sort';
import { VIEW_AXES } from './view-axis';

describe('CONTRACT_SORT_KEYS — 이 화면이 여는 계약 정렬 열', () => {
  /* 여기에 없는 열을 보내면 400이고, 빠뜨리면 쓸 수 있는 정렬이 화면에서 사라진다. */
  it('여섯 열이고 순서가 고정돼 있다', () => {
    expect(CONTRACT_SORT_KEYS).toEqual([
      'itemCode',
      'lotNo',
      'locationCode',
      'onHandQty',
      'availableQty',
      'lastTransactionAt',
    ]);
  });
});

describe('sortableKeysOf — 그 보기의 표에 실제로 있는 열만', () => {
  it('품목별에는 LOT·위치 정렬이 없다', () => {
    expect(sortableKeysOf('item')).toEqual([
      'itemCode',
      'onHandQty',
      'availableQty',
      'lastTransactionAt',
    ]);
  });

  it('LOT별에는 품목·LOT 정렬이 있고 위치 정렬이 없다', () => {
    expect(sortableKeysOf('lot')).toEqual([
      'itemCode',
      'lotNo',
      'onHandQty',
      'availableQty',
      'lastTransactionAt',
    ]);
  });

  it('위치별에는 위치·품목 정렬이 있고 LOT 정렬이 없다', () => {
    expect(sortableKeysOf('location')).toEqual([
      'locationCode',
      'itemCode',
      'onHandQty',
      'availableQty',
      'lastTransactionAt',
    ]);
  });

  /* 최근 거래 오름 · 내림차순(사용자 지시 2026-12-02). */
  it('모든 보기에서 최근 거래로 정렬할 수 있다', () => {
    for (const view of VIEW_AXES) {
      expect(sortableKeysOf(view)).toContain('lastTransactionAt');
    }
  });
});

describe('defaultSortKey — 보기마다의 기본 정렬', () => {
  it('축 열 오름차순이다', () => {
    expect(defaultSortKey('item')).toBe('itemCode,asc');
    expect(defaultSortKey('lot')).toBe('itemCode,asc');
    expect(defaultSortKey('location')).toBe('locationCode,asc');
  });
});

describe('readSortKey — 주소가 담은 정렬', () => {
  it('열과 방향을 그대로 읽는다', () => {
    expect(readSortKey('onHandQty,desc', 'item')).toBe('onHandQty,desc');
    expect(readSortKey('lotNo,asc', 'lot')).toBe('lotNo,asc');
  });

  it('방향 없는 옛 주소는 오름차순으로 읽는다', () => {
    expect(readSortKey('itemCode', 'item')).toBe('itemCode,asc');
  });

  it('키가 없으면 정렬하지 않는다', () => {
    expect(readSortKey(null, 'item')).toBeNull();
    expect(readSortKey('', 'item')).toBeNull();
  });

  it('모르는 열 · 방향은 버린다', () => {
    expect(readSortKey('itemName,asc', 'item')).toBeNull();
    expect(readSortKey('itemCode,up', 'item')).toBeNull();
    expect(readSortKey('itemCode,asc,desc', 'item')).toBeNull();
  });

  it('계약 열이어도 그 보기의 열이 아니면 버린다', () => {
    expect(readSortKey('lotNo,asc', 'item')).toBeNull();
    expect(readSortKey('locationCode,asc', 'lot')).toBeNull();
  });
});

describe('nextSortKey — 머리글을 눌렀을 때', () => {
  it('표가 돌린 방향을 그대로 따른다(없음 → 오름 → 내림 → 없음)', () => {
    expect(nextSortKey(null, { key: 'onHandQty', direction: 'ascending' }, 'item')).toBe(
      'onHandQty,asc',
    );
    expect(
      nextSortKey('onHandQty,asc', { key: 'onHandQty', direction: 'descending' }, 'item'),
    ).toBe('onHandQty,desc');
    expect(nextSortKey('onHandQty,desc', null, 'item')).toBeNull();
  });

  it('그 보기의 열이 아니면 정렬을 만들지 않는다', () => {
    expect(nextSortKey(null, { key: 'lotNo', direction: 'ascending' }, 'item')).toBeNull();
  });
});

describe('toSortState — 표에 넘기는 제어 정렬 상태', () => {
  it('방향을 그대로 표기한다', () => {
    expect(toSortState('itemCode,asc')).toEqual({ key: 'itemCode', direction: 'ascending' });
    expect(toSortState('lastTransactionAt,desc')).toEqual({
      key: 'lastTransactionAt',
      direction: 'descending',
    });
  });

  it('정렬이 없으면 표기하지 않는다', () => {
    expect(toSortState(null)).toBeNull();
  });
});

describe('toSortQuery — 계약으로 보내는 값', () => {
  it('열과 방향을 함께 싣는다', () => {
    expect(toSortQuery('onHandQty,desc')).toEqual({ sort: 'onHandQty,desc' });
  });

  it('정렬이 없으면 키 자체를 만들지 않는다', () => {
    expect(toSortQuery(null)).toEqual({});
  });
});

describe('수불 이력 정렬 — 영업일 · 발생 일시', () => {
  it('없거나 이상한 주소는 기본(영업일 내림차순)이다', () => {
    expect(DEFAULT_HISTORY_SORT).toBe('businessDate,desc');
    expect(readHistorySortKey(null)).toBe('businessDate,desc');
    expect(readHistorySortKey('transactionNo,asc')).toBe('businessDate,desc');
    expect(readHistorySortKey('occurredAt')).toBe('businessDate,desc');
  });

  it('주소의 열과 방향을 읽는다', () => {
    expect(readHistorySortKey('occurredAt,asc')).toBe('occurredAt,asc');
  });

  /* 이력은 늘 정렬되어 있어 「없음」이 없다 — 내림차순 다음은 오름차순이다. */
  it('같은 열을 누르면 내림 ↔ 오름을 오간다', () => {
    expect(nextHistorySortKey('businessDate,desc', null)).toBe('businessDate,asc');
    expect(
      nextHistorySortKey('businessDate,asc', { key: 'businessDate', direction: 'descending' }),
    ).toBe('businessDate,desc');
  });

  it('다른 열을 누르면 그 열 오름차순으로 옮긴다', () => {
    expect(
      nextHistorySortKey('businessDate,desc', { key: 'occurredAt', direction: 'ascending' }),
    ).toBe('occurredAt,asc');
  });

  it('정렬 열이 아니면 그대로 둔다', () => {
    expect(
      nextHistorySortKey('businessDate,desc', { key: 'transactionNo', direction: 'ascending' }),
    ).toBe('businessDate,desc');
  });
});
