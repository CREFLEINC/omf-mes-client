import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { shipDay, useCutOffReadCount, useTodayRequests } from './queries';

const page = { page: 0, size: 20, total: 0, totalElements: 0, totalPages: 1 };

const capturing = (pathname: string, body: unknown, seen: URL[]): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: (request) => {
    seen.push(new URL(request.url));
    return jsonResponse(body);
  },
});

describe('오늘 출하분', () => {
  it('시각 없이 날짜만 잡는다', () => {
    const day = shipDay(new Date(2026, 8, 1, 14, 30));

    expect(day.from).toBe('2026-09-01');
    expect(day.to).toBe('2026-09-01');
  });

  it('기간을 비우지 않고 묻는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch([
      capturing('/logistics/shipment-requests', { items: [], page }, seen),
    ]);

    const { result } = renderHookWithProviders(() => useTodayRequests(new Date(2026, 8, 1)), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen[0]?.searchParams.get('shipDateFrom')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(seen[0]?.searchParams.get('shipDateTo')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('상태 코드로 거르지 않는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch([
      capturing('/logistics/shipment-requests', { items: [], page }, seen),
    ]);

    const { result } = renderHookWithProviders(() => useTodayRequests(new Date(2026, 8, 1)), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen[0]?.searchParams.get('statusCode')).toBeNull();
  });

  it('Q9 출하 완료된 지시서는 세우지 않는다', async () => {
    const fetch = createStubFetch([
      capturing(
        '/logistics/shipment-requests',
        {
          items: [
            { shipmentRequestId: 1, completedShipment: null },
            { shipmentRequestId: 2, completedShipment: { shipmentId: 9, shipmentNo: 'SH-1' } },
          ],
          page: { ...page, total: 2 },
        },
        [],
      ),
    ]);

    const { result } = renderHookWithProviders(() => useTodayRequests(new Date(2026, 8, 1)), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.map((each) => each.shipmentRequestId)).toEqual([1]);
  });
});

const PAGE_ROWS = 50;

const paged = (total: number, seen: string[]): StubRoute => ({
  match: (request) => new URL(request.url).pathname === '/logistics/shipment-requests',
  respond: (request) => {
    const pageNo = Number(new URL(request.url).searchParams.get('page') ?? '1');
    const start = (pageNo - 1) * PAGE_ROWS;
    const count = Math.max(0, Math.min(PAGE_ROWS, total - start));

    seen.push(String(pageNo));

    return jsonResponse({
      items: Array.from({ length: count }, (_, index) => ({
        shipmentRequestId: start + index + 1,
        completedShipment:
          (start + index) % 10 === 0 ? { shipmentId: 9, shipmentNo: 'SH-1' } : null,
      })),
      page: { ...page, page: pageNo, size: PAGE_ROWS, total },
    });
  },
});

describe('오늘 출하 요청서가 한 쪽을 넘는 날', () => {
  it('끝 쪽까지 받고 출하 완료된 것만 뺀다', async () => {
    const seen: string[] = [];
    const fetch = createStubFetch([paged(120, seen)]);

    const { result } = renderHookWithProviders(
      () => ({
        requests: useTodayRequests(new Date(2026, 8, 1)),
        cutOffReadCount: useCutOffReadCount(new Date(2026, 8, 1)),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.requests.isSuccess).toBe(true);
    });
    expect(seen).toEqual(['1', '2', '3']);
    expect(result.current.requests.data).toHaveLength(108);
    expect(result.current.requests.data?.at(-1)?.shipmentRequestId).toBe(120);
    expect(result.current.cutOffReadCount).toBeNull();
  });

  it('상한까지 받고도 남으면 받은 건수를 알린다', async () => {
    const seen: string[] = [];
    const fetch = createStubFetch([paged(5000, seen)]);

    const { result } = renderHookWithProviders(() => useCutOffReadCount(new Date(2026, 8, 1)), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current).toBe(2500);
    });
    expect(seen).toHaveLength(50);
  });
});
