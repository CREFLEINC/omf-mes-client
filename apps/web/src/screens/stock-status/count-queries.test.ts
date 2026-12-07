import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { stockAdjustKeys, type CountVarianceLinesResult } from '../stock-adjust/queries';
import { countDetailBody, countLineResponse } from '../stocktaking/fixtures';
import { toCountDetailView } from '../stocktaking/types';
import {
  useAdjustableVariance,
  useCountLineHolds,
  useLotNumbers,
  useRemainingVarianceCheck,
} from './count-queries';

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

describe('useRemainingVarianceCheck — 다시 센 줄에 남은 차이(omf-all-around#451)', () => {
  const COUNT = 9001;
  const LINES_PATH = `/inventory/counts/${String(COUNT)}/lines`;
  const remaining = [
    countLineResponse({ inventoryCountLineId: 11, countedQty: 10, systemQty: 8, varianceQty: 2 }),
  ];

  it('조정 창이 싣는 목록(varianceOnly)을 새로 읽어 저장한 줄이 있으면 참 — 읽은 목록이 창의 차이 수량으로 남는다', async () => {
    const queries: string[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === LINES_PATH,
        respond: (request) => {
          queries.push(new URL(request.url).search);

          return jsonResponse({ items: remaining, page: { page: 1, size: 200, total: 1 } });
        },
      },
    ]);
    const { result, queryClient } = renderHookWithProviders(
      () => useRemainingVarianceCheck(COUNT),
      { fetch },
    );

    await expect(result.current([11])).resolves.toBe(true);
    await expect(result.current([12])).resolves.toBe(false);
    expect(queries.every((search) => search.includes('varianceOnly=true'))).toBe(true);
    const cached = queryClient.getQueryData<CountVarianceLinesResult>(
      stockAdjustKeys.varianceLines(COUNT),
    );
    expect(cached?.lines.map((line) => [line.inventoryCountLineId, line.varianceQty])).toEqual([[11, 2]]);
  });

  it('저장한 줄이 없거나 목록을 못 읽으면 거짓이다(창을 열지 않는다)', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === LINES_PATH,
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);
    const { result } = renderHookWithProviders(() => useRemainingVarianceCheck(COUNT), { fetch });

    await expect(result.current([])).resolves.toBe(false);
    await expect(result.current([11])).resolves.toBe(false);
  });
});

describe('useCountLineHolds — 줄 잠김(omf-all-around#451)', () => {
  const COUNT = 9001;
  /** 전표마다 실사 줄 하나 — 801 결재를 못 읽음 · 802 반려 · 803 반영. */
  const adjustments = [
    { inventoryAdjustmentId: 801, statusCode: 'REGISTERED', approvalRequestId: 701, line: 11 },
    { inventoryAdjustmentId: 802, statusCode: 'REGISTERED', approvalRequestId: 702, line: 12 },
    { inventoryAdjustmentId: 803, statusCode: 'POSTED', approvalRequestId: null, line: 13 },
  ];

  it('결재 하나를 못 읽어도 나머지로 가르고, 못 읽은 전표의 줄은 잠근다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/inventory/adjustments',
        respond: () =>
          jsonResponse({
            items: adjustments.map(({ line: _line, ...adjustment }) => adjustment),
            page: { page: 1, size: 200, total: adjustments.length },
          }),
      },
      {
        match: (request) => /^\/inventory\/adjustments\/\d+\/lines$/.test(new URL(request.url).pathname),
        respond: (request) => {
          const id = Number(new URL(request.url).pathname.split('/')[3]);
          const line = adjustments.find((entry) => entry.inventoryAdjustmentId === id)?.line;

          return jsonResponse({ items: [{ inventoryCountLineId: line }], page: { page: 1, size: 200, total: 1 } });
        },
      },
      {
        match: (request) => new URL(request.url).pathname === '/app/approval-requests/701',
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
      {
        match: (request) => new URL(request.url).pathname === '/app/approval-requests/702',
        respond: () => jsonResponse({ request: { approvalRequestId: 702, statusCode: 'REJECTED' } }),
      },
    ]);
    const { result } = renderHookWithProviders(() => useCountLineHolds(COUNT), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect([...(result.current.data?.locked ?? [])]).toEqual([11]);
    expect([...(result.current.data?.approved ?? [])]).toEqual([]);
    expect([...(result.current.data?.released ?? [])]).toEqual([13]);
  });
});

describe('useAdjustableVariance — 실사 정보 [재고 조정](omf-all-around#451)', () => {
  const COUNT = 9001;

  it('처음 그릴 때 한 번만 읽고, 실사 요약이 바뀌면 다시 읽는다', async () => {
    let calls = 0;
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === `/inventory/counts/${String(COUNT)}/lines`,
        respond: () => {
          calls += 1;

          return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
        },
      },
    ]);
    let detail = toCountDetailView(countDetailBody({ inventoryCountId: COUNT }, { varianceCount: 2 }));
    const { result, rerender } = renderHookWithProviders(() => useAdjustableVariance(detail, true), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
    rerender();
    expect(calls).toBe(1);

    detail = toCountDetailView(countDetailBody({ inventoryCountId: COUNT }, { varianceCount: 1 }));
    rerender();
    await waitFor(() => {
      expect(calls).toBe(2);
    });
  });
});
