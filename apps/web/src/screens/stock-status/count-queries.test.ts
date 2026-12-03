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
  it('줄의 LOT 번호로 하나씩 풀어 품목의 LOT이 200건을 넘어도 번호가 선다 — 없는 LOT만 「알 수 없음」', async () => {
    const requested: string[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => request.method === 'GET' && new URL(request.url).pathname.startsWith('/trace/lots/'),
        respond: (request) => {
          const path = new URL(request.url).pathname;
          requested.push(path);

          return path.endsWith('/404')
            ? jsonResponse({ code: 'NOT_FOUND', message: '없음' }, { status: 404 })
            : jsonResponse({ lot: { lotId: 250, lotNo: 'LOT-250' } });
        },
      },
    ]);

    const { result } = renderHookWithProviders(() => useLotNumbers([250, 250, 404]), { fetch });

    await waitFor(() => {
      expect(result.current(250)).toEqual({ kind: 'named', label: 'LOT-250' });
      expect(result.current(404)).toEqual({ kind: 'unknown' });
    });
    /* 같은 LOT은 한 번만 부르고, 품목 단위 첫 쪽 목록(`/trace/lots?itemId=`)은 부르지 않는다. */
    expect([...new Set(requested)].sort()).toEqual(['/trace/lots/250', '/trace/lots/404']);
    expect(requested.filter((path) => path === '/trace/lots/250')).toHaveLength(1);
  });
});
