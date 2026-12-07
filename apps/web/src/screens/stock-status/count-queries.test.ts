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
  useLotNumbers,
  usePostedCountLines,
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

describe('usePostedCountLines — 반영된 조정이 걸린 줄(omf-all-around#451)', () => {
  const COUNT = 9001;

  it('반영된 전표만 물어 그 줄을 모으고, 결재 상세는 읽지 않는다(잠김은 줄의 adjustmentLockCode)', async () => {
    const requested: string[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/inventory/adjustments',
        respond: (request) => {
          requested.push(new URL(request.url).search);

          return jsonResponse({
            items: [{ inventoryAdjustmentId: 803, statusCode: 'POSTED' }],
            page: { page: 1, size: 100, total: 1 },
          });
        },
      },
      {
        match: (request) => new URL(request.url).pathname === '/inventory/adjustments/803/lines',
        respond: () =>
          jsonResponse({ items: [{ inventoryCountLineId: 13 }], page: { page: 1, size: 200, total: 1 } }),
      },
      {
        match: (request) => new URL(request.url).pathname.startsWith('/app/approval-requests/'),
        respond: () => {
          requested.push('approval');

          return jsonResponse({ message: '' }, { status: 403 });
        },
      },
    ]);
    const { result } = renderHookWithProviders(() => usePostedCountLines(COUNT), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect([...(result.current.data ?? [])]).toEqual([13]);
    expect(requested).toHaveLength(1);
    expect(requested[0]).toContain('statusCode=POSTED');
  });
});

describe('useAdjustableVariance — 실사 정보 [재고 조정](omf-all-around#451)', () => {
  const COUNT = 9001;

  it('처음 그릴 때 한 번만 읽고, 저장 · 조정이 조회 키를 무효화하면 다시 읽는다', async () => {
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
    const detail = toCountDetailView(countDetailBody({ inventoryCountId: COUNT }, { varianceCount: 2 }));
    const { result, rerender, queryClient } = renderHookWithProviders(
      () => useAdjustableVariance(detail, true),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
    rerender();
    expect(calls).toBe(1);

    await queryClient.invalidateQueries({ queryKey: stockAdjustKeys.varianceLines(COUNT) });
    await waitFor(() => {
      expect(calls).toBe(2);
    });
  });
});
