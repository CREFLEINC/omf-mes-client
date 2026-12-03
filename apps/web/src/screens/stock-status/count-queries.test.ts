import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { uncountedLineResponse } from '../stocktaking/fixtures';
import { useLotNumbers, useUncountedLines } from './count-queries';

const COUNT_ID = 9001;
const LINES_PATH = `/inventory/counts/${COUNT_ID}/lines`;
const TOTAL = 250;

const linesRoute = (failPage?: number): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === LINES_PATH,
  respond: (request) => {
    const query = new URL(request.url).searchParams;
    const page = Number(query.get('page'));
    const size = Number(query.get('size'));

    if (page === failPage) return jsonResponse({ code: 'SAMPLE_ERROR' }, { status: 500 });

    const from = (page - 1) * size;
    const count = Math.max(0, Math.min(size, TOTAL - from));
    const items = Array.from({ length: count }, (_, index) =>
      uncountedLineResponse({ inventoryCountLineId: from + index + 1, lineNo: from + index + 1 }),
    );

    return jsonResponse({ items, page: { page, size, total: TOTAL } });
  },
});

describe('useUncountedLines (omf-all-around#393)', () => {
  it('미실사 줄을 page.total 까지 모든 쪽에서 모은다 — 200줄에서 멈추지 않는다', async () => {
    const { result } = renderHookWithProviders(() => useUncountedLines(COUNT_ID), {
      fetch: createStubFetch([linesRoute()]),
    });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(result.current.data).toHaveLength(TOTAL);
  });

  it('한 쪽이라도 실패하면 일부만 내지 않고 조회 전체가 실패한다', async () => {
    const { result } = renderHookWithProviders(() => useUncountedLines(COUNT_ID), {
      fetch: createStubFetch([linesRoute(2)]),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.data).toBeUndefined();
  });
});

describe('useLotNumbers — 실사 입력 LOT 칸(QA C2)', () => {
  const ITEM = 500;
  const LOT_TOTAL = 452;

  /** 품목 LOT 목록 — 쪽마다 200건, 번호는 1..452. */
  const lotListRoute = (requested: string[]): StubRoute => ({
    match: (request) => request.method === 'GET' && new URL(request.url).pathname === '/trace/lots',
    respond: (request) => {
      const query = new URL(request.url).searchParams;
      const page = Number(query.get('page'));
      const size = Number(query.get('size'));
      requested.push(`list:${String(page)}`);
      const from = (page - 1) * size;
      const count = Math.max(0, Math.min(size, LOT_TOTAL - from));
      const items = Array.from({ length: count }, (_, index) => ({
        lotId: from + index + 1,
        lotNo: `LOT-${String(from + index + 1)}`,
      }));

      return jsonResponse({ items, page: { page, size, total: LOT_TOTAL } });
    },
  });
  const lotDetailRoute = (requested: string[]): StubRoute => ({
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname.startsWith('/trace/lots/'),
    respond: (request) => {
      const path = new URL(request.url).pathname;
      requested.push(path);

      return path.endsWith('/9999')
        ? jsonResponse({ code: 'NOT_FOUND', message: '없음' }, { status: 404 })
        : jsonResponse({ lot: { lotId: 7777, lotNo: 'LOT-7777' } });
    },
  });

  it('품목 LOT 목록을 쪽을 넘기며 읽다가 필요한 LOT이 다 풀리면 멈춘다 — LOT마다 부르지 않는다', async () => {
    const requested: string[] = [];
    const fetch = createStubFetch([lotListRoute(requested), lotDetailRoute(requested)]);
    const lines = [5, 250, 250, 260].map((lotId) => ({ itemId: ITEM, lotId }));

    const { result } = renderHookWithProviders(() => useLotNumbers(lines), { fetch });

    await waitFor(() => {
      expect(result.current(250)).toEqual({ kind: 'named', label: 'LOT-250' });
    });
    expect(result.current(5)).toEqual({ kind: 'named', label: 'LOT-5' });
    expect(result.current(260)).toEqual({ kind: 'named', label: 'LOT-260' });
    /* 260은 둘째 쪽에 있다 — 셋째 쪽은 읽지 않고, 번호별 조회도 없다. */
    expect(requested).toEqual(['list:1', 'list:2']);
  });

  it('목록을 끝까지 읽고도 없는 LOT만 번호로 부른다 — 없는 LOT은 「알 수 없음」', async () => {
    const requested: string[] = [];
    const fetch = createStubFetch([lotListRoute(requested), lotDetailRoute(requested)]);
    const lines = [
      { itemId: ITEM, lotId: 3 },
      { itemId: ITEM, lotId: 7777 },
      { itemId: ITEM, lotId: 9999 },
    ];

    const { result } = renderHookWithProviders(() => useLotNumbers(lines), { fetch });

    await waitFor(() => {
      expect(result.current(7777)).toEqual({ kind: 'named', label: 'LOT-7777' });
      expect(result.current(9999)).toEqual({ kind: 'unknown' });
    });
    expect(result.current(3)).toEqual({ kind: 'named', label: 'LOT-3' });
    expect(requested.filter((entry) => entry.startsWith('list:'))).toEqual(['list:1', 'list:2', 'list:3']);
    expect(requested.filter((entry) => entry.startsWith('/')).sort()).toEqual([
      '/trace/lots/7777',
      '/trace/lots/9999',
    ]);
  });
});
