import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useCurrentLot, useWorkOrderLots } from './flow-queries';

const pathOf = (request: Request): string => new URL(request.url).pathname;

describe('useCurrentLot', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('배포 빌드에서도 서버에 현재 LOT 한 건을 묻고, 0건이면 null 이다', async () => {
    vi.stubEnv('MODE', 'production');
    const urls: URL[] = [];
    let items: unknown[] = [{ lotId: 11, lotNo: 'LOT-11' }];
    const fetch = createStubFetch([
      {
        match: (request) => pathOf(request) === '/trace/lots',
        respond: (request) => {
          urls.push(new URL(request.url));
          return jsonResponse({ items, page: { page: 1, size: 1, total: items.length } });
        },
      },
      {
        match: (request) => pathOf(request) === '/production/production-results',
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
      },
    ]);

    const { result } = renderHookWithProviders(() => useCurrentLot(701), { fetch });
    await waitFor(() => expect(result.current.data).toEqual({ lotId: 11, lotNo: 'LOT-11' }));
    expect(urls[0]?.searchParams.get('workOrderId')).toBe('701');
    expect(urls[0]?.searchParams.get('currentOnly')).toBe('true');
    expect(urls[0]?.searchParams.has('completed')).toBe(false);
    expect(urls[0]?.searchParams.has('size')).toBe(false);

    items = [];
    await result.current.refetch();
    await waitFor(() => expect(result.current.data).toBeNull());
  });
});

describe('useWorkOrderLots — LOT 이 한 쪽을 넘는 작업지시', () => {
  it('다음 쪽까지 읽어 뒤쪽 LOT 도 회차 요약에 넘긴다', async () => {
    const lots = Array.from({ length: 230 }, (_, index) => ({
      lotId: 5000 + index,
      lotNo: `SYN-LOT-${String(index).padStart(3, '0')}`,
    }));
    const fetch = createStubFetch([
      {
        match: (request) => pathOf(request) === '/trace/lots',
        respond: (request) => {
          const params = new URL(request.url).searchParams;
          const page = Number(params.get('page') ?? '1');
          const size = Number(params.get('size') ?? '50');
          const start = (page - 1) * size;

          return jsonResponse({
            items: lots.slice(start, start + size),
            page: { page, size, total: lots.length },
          });
        },
      },
    ]);

    const { result } = renderHookWithProviders(() => useWorkOrderLots(701), { fetch });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.items).toHaveLength(230);
    expect(result.current.data?.items.at(-1)?.lotId).toBe(5229);
    expect(result.current.data?.truncated).toBe(false);
  });
});
