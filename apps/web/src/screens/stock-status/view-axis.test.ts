import { describe, expect, it } from 'vitest';

import {
  DEFAULT_VIEW,
  VIEW_AXES,
  groupAxisOf,
  readViewAxis,
  toGroupByQuery,
  type ViewAxis,
} from './view-axis';

describe('readViewAxis — 주소가 담은 보기', () => {
  it('세 값을 그대로 읽는다', () => {
    expect(readViewAxis('item')).toBe('item');
    expect(readViewAxis('lot')).toBe('lot');
    expect(readViewAxis('location')).toBe('location');
  });

  it('모르는 값·빈 값·없는 키는 품목별로 읽는다', () => {
    expect(readViewAxis('xyz')).toBe(DEFAULT_VIEW);
    expect(readViewAxis('')).toBe(DEFAULT_VIEW);
    expect(readViewAxis(null)).toBe(DEFAULT_VIEW);
    expect(readViewAxis('ITEM')).toBe(DEFAULT_VIEW);
  });

  it('기본 보기가 품목별이다', () => {
    expect(DEFAULT_VIEW).toBe('item');
  });

  it('보기 목록의 순서가 탭 순서다', () => {
    expect(VIEW_AXES).toEqual(['item', 'lot', 'location']);
  });
});

describe('readViewAxis — LOT별 보기는 품목 없이도 연다(omf-all-around#379)', () => {
  it('주소의 view=lot 을 그대로 LOT별로 읽는다', () => {
    expect(readViewAxis('lot')).toBe('lot');
  });
});

describe('toGroupByQuery — 보기를 계약 파라미터로', () => {
  it('품목별은 groupBy를 만들지 않는다', () => {
    expect(toGroupByQuery('item')).toEqual({});
    expect(Object.hasOwn(toGroupByQuery('item'), 'groupBy')).toBe(false);
  });

  it('LOT별·위치별은 계약 열거값을 싣는다', () => {
    expect(toGroupByQuery('lot')).toEqual({ groupBy: 'LOT' });
    expect(toGroupByQuery('location')).toEqual({ groupBy: 'LOCATION' });
  });

  it('세 보기 밖의 값을 만들어 내지 않는다', () => {
    const allowed = new Set(['LOT', 'LOCATION']);

    for (const view of VIEW_AXES) {
      const query = toGroupByQuery(view);

      if (query.groupBy !== undefined) expect(allowed.has(query.groupBy)).toBe(true);
    }
  });
});

describe('groupAxisOf — 1단 그룹 헤더의 축', () => {
  it('품목별에는 그룹 축이 없다', () => {
    expect(groupAxisOf('item')).toBeNull();
  });

  it('LOT별 · 위치별도 묶지 않는다', () => {
    expect(groupAxisOf('lot')).toBeNull();
    expect(groupAxisOf('location')).toBeNull();
  });

  it('그룹 축이 언제나 하나이거나 없다', () => {
    const axes: (string | null)[] = VIEW_AXES.map((view: ViewAxis) => groupAxisOf(view));

    for (const axis of axes) {
      expect(axis === null || typeof axis === 'string').toBe(true);
    }
  });
});
