import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { type ProgressFilters, toProgressListQuery, toStatusCountQuery } from './filters';
import {
  useWorkOrderCrew,
  useWorkOrderDetail,
  useWorkOrderProgressList,
  useWorkOrderStatusCounts,
  workOrderProgressKeys,
} from './queries';
import { DEFAULT_SORT } from './sort';

const KST = 540;

const filters = (overrides: Partial<ProgressFilters> = {}): ProgressFilters => ({
  from: '2026-08-01',
  to: '2026-08-30',
  productionLineId: '',
  statusCode: '',
  processId: '',
  keyword: '',
  itemQ: '',
  shiftId: '',
  includeCancelled: false,
  includeBomChildren: false,
  ...overrides,
});

const queryFor = (overrides: Partial<ProgressFilters> = {}) =>
  toProgressListQuery(filters(overrides), DEFAULT_SORT, 1, KST);

const collecting = (): { urls: string[]; fetch: StubFetch } => {
  const urls: string[] = [];
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(`${url.pathname}${url.search}`);
    return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
  };

  return { urls, fetch };
};

describe('workOrderProgressKeys', () => {
  it('조건이 다르면 캐시도 갈린다 — 앞 조건의 결과를 보이지 않는다', () => {
    expect(workOrderProgressKeys.list(queryFor())).not.toEqual(
      workOrderProgressKeys.list(queryFor({ productionLineId: '7' })),
    );
  });

  it('고른 W/O 가 다르면 상세 캐시도 갈린다', () => {
    expect(workOrderProgressKeys.detail(7001)).not.toEqual(workOrderProgressKeys.detail(7002));
  });

  it('무효화 뿌리 키가 모든 갈래를 덮는다', () => {
    for (const key of [
      workOrderProgressKeys.list(queryFor()),
      workOrderProgressKeys.statusCounts(null),
      workOrderProgressKeys.detail(7001),
    ]) {
      expect(key.slice(0, 1)).toEqual([...workOrderProgressKeys.all]);
    }
  });
});

describe('조회를 열지 않는 자리', () => {
  it('⛔ 기간이 막히면 요청도 없고 오류도 아니다', async () => {
    const { urls, fetch } = collecting();

    const { result } = renderHookWithProviders(() => useWorkOrderProgressList(null), { fetch });

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });
    expect(urls).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it('⛔ 고르기 전에는 상세를 부르지 않는다 — 0 으로 부르지도 않는다', async () => {
    const { urls, fetch } = collecting();

    const { result } = renderHookWithProviders(() => useWorkOrderDetail(null), { fetch });

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });
    expect(urls).toEqual([]);
    expect(result.current.isError).toBe(false);
  });
});

describe('useWorkOrderProgressList', () => {
  it('조건을 그대로 싣는다', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(() => useWorkOrderProgressList(queryFor({ productionLineId: '7' })), {
      fetch,
    });

    await waitFor(() => {
      expect(urls).toHaveLength(1);
    });
    const params = new URLSearchParams(urls[0]?.split('?')[1] ?? '');
    expect(params.get('plannedStartFrom')).toBe('2026-08-01T00:00:00+09:00');
    expect(params.get('plannedStartTo')).toBe('2026-08-31T00:00:00+09:00');
    expect(params.get('productionLineId')).toBe('7');
    expect(params.get('sort')).toBe('plannedStartAt,asc');
    expect(params.get('size')).toBe('50');
  });

  it('실적 누계를 함께 받는다 — 목록의 양품·달성률이 여기서 온다', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(() => useWorkOrderProgressList(queryFor()), { fetch });

    await waitFor(() => {
      expect(urls).toHaveLength(1);
    });
    expect(new URLSearchParams(urls[0]?.split('?')[1] ?? '').get('withProgress')).toBe('true');
  });

  it('⛔ 가만히 두면 다시 부르지 않는다 — 폴링이 없다', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(() => useWorkOrderProgressList(queryFor()), { fetch });

    await waitFor(() => {
      expect(urls).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(urls).toHaveLength(1);
  });

  it('조회 실패를 오류로 알린다 — 조용히 빈 목록으로 두지 않는다', async () => {
    const fetch: StubFetch = async () => jsonResponse({ message: '실패' }, { status: 500 });

    const { result } = renderHookWithProviders(() => useWorkOrderProgressList(queryFor()), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });
});

describe('useWorkOrderDetail', () => {
  it('고른 W/O 의 상세를 실적 누계와 함께 부른다', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(() => useWorkOrderDetail(7001), { fetch });

    await waitFor(() => {
      expect(urls).toEqual(['/production/work-orders/7001?withProgress=true']);
    });
  });
});

describe('useWorkOrderCrew', () => {
  it('배포 전 서버면 열린·끝난 세션과 남은·떠난 참여자를 따로 받아 합친다', async () => {
    const urls: string[] = [];
    const fetch: StubFetch = async (request) => {
      const url = new URL(request.url);
      urls.push(`${decodeURIComponent(url.pathname)}${url.search}`);
      const page = (items: unknown[]) => ({
        items,
        page: { page: 1, size: 200, total: items.length },
      });

      if (url.pathname === '/production/work-sessions') {
        const open = url.searchParams.get('open') !== 'false';
        return jsonResponse(
          page([
            {
              workSessionId: open ? 1 : 2,
              workOrderId: 7001,
              sessionNo: open ? 2 : 1,
              terminalId: 1,
              startedAt: '2026-10-20T08:00:00+09:00',
              statusCode: 'SYN',
            },
          ]),
        );
      }
      if (url.pathname.endsWith('/workers')) {
        const active = url.searchParams.get('active') === 'true';
        return jsonResponse([
          {
            workSessionWorkerId: active ? 11 : 12,
            workerId: active ? 101 : 102,
            workerRoleCode: active ? 'MAIN' : 'SUB',
            joinedAt: '2026-10-20T08:00:00+09:00',
          },
        ]);
      }
      if (url.pathname === '/production/production-results') {
        return jsonResponse(
          page([
            {
              productionResultId: 1,
              productionResultNo: 'PR-1',
              workOrderId: 7001,
              resultSequence: 1,
              goodQty: 5,
              defectQty: 0,
              holdQty: 0,
              scrapQty: 0,
              reworkQty: 0,
              uomId: 1,
              resultSourceCode: 'MANUAL',
              occurredAt: '2026-10-20T09:00:00+09:00',
              workerId: 309,
              statusCode: 'SYN',
              workerAllocations: [],
            },
          ]),
        );
      }
      if (url.pathname === '/mdm/workers/309') {
        return jsonResponse({ worker: { workerId: 309, workerNo: 'W309', workerName: '실적자' } });
      }
      return jsonResponse(page([]));
    };

    const { result } = renderHookWithProviders(() => useWorkOrderCrew(7001), { fetch });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.sessions.map((session) => session.sessionNo)).toEqual([1, 2]);
    expect(
      result.current.data?.sessions[0]?.participants.map((row) => row.workSessionWorkerId),
    ).toEqual([11, 12]);
    expect(result.current.data?.workerResults.map((row) => [row.workerId, row.workerName])).toEqual(
      [[309, '실적자']],
    );
    expect(urls).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^\/production\/work-sessions\?.*includeEnded=true/),
        expect.stringMatching(/^\/production\/work-sessions\?.*open=false/),
        expect.stringMatching(/^\/production\/production-results\?.*workOrderId=7001/),
        '/production/work-sessions/1/workers?active=true',
        '/production/work-sessions/1/workers?active=false',
      ]),
    );
  });

  it('세션 목록 한 번에 열린 · 끝난 세션과 참여자 전부를 받고, 세션마다 참여자를 따로 부르지 않는다', async () => {
    const urls: string[] = [];
    const worker = (id: number, role: string) => ({
      workSessionWorkerId: id,
      workerId: 100 + id,
      workerRoleCode: role,
      joinedAt: '2026-10-20T08:00:00+09:00',
    });
    const fetch: StubFetch = async (request) => {
      const url = new URL(request.url);
      urls.push(`${url.pathname}${url.search}`);
      const page = (items: unknown[]) => ({
        items,
        page: { page: 1, size: 200, total: items.length },
      });
      if (url.pathname === '/production/work-sessions') {
        expect(url.searchParams.get('includeEnded')).toBe('true');
        expect(url.searchParams.get('withWorkers')).toBe('true');
        return jsonResponse(
          page(
            [1, 2].map((id) => ({
              workSessionId: id,
              workOrderId: 7001,
              sessionNo: id,
              terminalId: 1,
              startedAt: '2026-10-20T08:00:00+09:00',
              statusCode: 'SYN',
              workers: id === 1 ? [worker(11, 'MAIN'), worker(12, 'SUB')] : [worker(21, 'MAIN')],
            })),
          ),
        );
      }
      return jsonResponse(page([]));
    };

    const { result } = renderHookWithProviders(() => useWorkOrderCrew(7001), { fetch });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.sessions.map((session) => session.sessionNo)).toEqual([1, 2]);
    expect(
      result.current.data?.sessions.map((session) =>
        session.participants.map((row) => row.workSessionWorkerId),
      ),
    ).toEqual([[11, 12], [21]]);
    expect(urls.filter((url) => url.startsWith('/production/work-sessions'))).toHaveLength(1);
    expect(urls.some((url) => url.includes('/workers'))).toBe(false);
  });
});

describe('useWorkOrderStatusCounts', () => {
  it('⛔ 상태를 고르지 않았으면 요청도 없고 오류도 아니다', async () => {
    const { urls, fetch } = collecting();

    const { result } = renderHookWithProviders(() => useWorkOrderStatusCounts(null), { fetch });
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(urls).toHaveLength(0);
    expect(result.current.isError).toBe(false);
  });

  it('상태를 뺀 조건으로 요약만 받는다 — 줄은 한 건만', async () => {
    const urls: string[] = [];
    const fetch: StubFetch = async (request) => {
      const url = new URL(request.url);
      urls.push(`${url.pathname}${url.search}`);
      return jsonResponse({
        items: [],
        page: { page: 1, size: 1, total: 4 },
        summary: { totalCount: 4, statusCounts: { SYN_RUN: 3, SYN_DONE: 1 } },
      });
    };

    const { result } = renderHookWithProviders(
      () =>
        useWorkOrderStatusCounts(
          toStatusCountQuery(filters({ statusCode: 'SYN_RUN', productionLineId: '7' }), KST),
        ),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.data?.statusCounts).toEqual({ SYN_RUN: 3, SYN_DONE: 1 });
    });
    const sent = new URLSearchParams(urls[0]?.split('?')[1] ?? '');
    expect(sent.get('withSummary')).toBe('true');
    expect(sent.get('size')).toBe('1');
    expect(sent.get('productionLineId')).toBe('7');
    expect(sent.has('statusCode')).toBe(false);
  });
});
