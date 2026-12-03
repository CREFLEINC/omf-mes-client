import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { uncountedLineResponse } from '../stocktaking/fixtures';
import { useUncountedLines } from './count-queries';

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
