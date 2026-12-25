// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useClientPage } from './client-page';

const rows = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

describe('useClientPage', () => {
  it('100건 이하여도 쪽 이동을 늘 그린다 — 총 건수 · 1/1(#197)', () => {
    const { result } = renderHook(() => useClientPage(rows(10)));

    expect(result.current.rows).toHaveLength(10);
    expect(result.current.nav.meta).toEqual({ page: 1, size: 100, total: 10 });
  });

  it('기본 100건씩 나누고, 쪽 크기를 바꾸면 첫 쪽으로 돌아간다', () => {
    const { result } = renderHook(() => useClientPage(rows(105)));

    expect(result.current.rows).toEqual(rows(100));
    act(() => result.current.nav.onChangePage(2));
    expect(result.current.rows).toEqual([101, 102, 103, 104, 105]);

    act(() => result.current.nav.onChangeSize(10));
    expect(result.current.nav.meta).toEqual({ page: 1, size: 10, total: 105 });
    expect(result.current.rows).toEqual(rows(10));
  });

  it('줄이 줄어 지금 쪽이 비면 마지막 쪽을 보인다', () => {
    const { result, rerender } = renderHook(({ count }) => useClientPage(rows(count)), {
      initialProps: { count: 250 },
    });
    act(() => result.current.nav.onChangePage(3));
    rerender({ count: 105 });

    expect(result.current.nav.meta.page).toBe(2);
    expect(result.current.rows).toEqual([101, 102, 103, 104, 105]);
  });

  it('정렬은 쪽을 나누기 전에 전체 줄에 건다 — 내림차순이면 첫 쪽에 가장 큰 값', () => {
    const { result } = renderHook(() => useClientPage(rows(115), { n: (row) => row }));
    act(() => result.current.nav.onChangePage(2));
    act(() => result.current.onSortChange({ key: 'n', direction: 'descending' }));

    expect(result.current.nav.meta.page).toBe(1);
    expect(result.current.rows).toHaveLength(100);
    expect(result.current.rows.slice(0, 5)).toEqual([115, 114, 113, 112, 111]);
  });
});
