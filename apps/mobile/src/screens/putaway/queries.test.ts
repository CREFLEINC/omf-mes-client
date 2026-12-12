import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { usePendingLots, usePutawayTasks } from './queries';

const page = { page: 0, size: 20, totalElements: 0, totalPages: 1 };

const capturing = (pathname: string, body: unknown, seen: URL[]): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: (request) => {
    seen.push(new URL(request.url));
    return jsonResponse(body);
  },
});

describe('적치 지시 조회', () => {
  it('적치 대기 상태로 좁혀 묻는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch([
      capturing('/logistics/putaway-tasks', { items: [], page }, seen),
    ]);

    const { result } = renderHookWithProviders(() => usePutawayTasks(77), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen[0]?.searchParams.get('statusCode')).toBe('PENDING');
  });

  it('담당자로 거르지 않는다 — 요청에 assignedWorkerId 가 없다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch([
      capturing('/logistics/putaway-tasks', { items: [], page }, seen),
    ]);

    const { result } = renderHookWithProviders(() => usePutawayTasks(77), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen[0]?.searchParams.has('assignedWorkerId')).toBe(false);
  });

  it('작업자를 확인하기 전에는 묻지 않는다', () => {
    const fetch = createStubFetch([]);

    const { result } = renderHookWithProviders(() => usePutawayTasks(null), { fetch });

    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('적치 대기 LOT 조회', () => {
  const lot = (lotId: number) => ({ lotId, lotNo: `LOT-${String(lotId)}` });

  const paged = (total: number, seen: number[]): StubRoute => ({
    match: (request) => new URL(request.url).pathname === '/logistics/putaway-pending-lots',
    respond: (request) => {
      const at = Number(new URL(request.url).searchParams.get('page'));
      const from = (at - 1) * 100;
      seen.push(at);

      return jsonResponse({
        items: Array.from({ length: Math.max(0, Math.min(100, total - from)) }, (_, index) =>
          lot(from + index + 1),
        ),
        page: { page: at, size: 100, total },
      });
    },
  });

  it('100건이 넘으면 끝 쪽까지 이어 받는다', async () => {
    const seen: number[] = [];
    const { result } = renderHookWithProviders(() => usePendingLots(77), {
      fetch: createStubFetch([paged(230, seen)]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen).toEqual([1, 2, 3]);
    expect(result.current.data?.items).toHaveLength(230);
    expect(result.current.data?.total).toBe(230);
  });

  it('한 쪽에 다 들어오면 한 번만 묻는다', async () => {
    const seen: number[] = [];
    const { result } = renderHookWithProviders(() => usePendingLots(77), {
      fetch: createStubFetch([paged(3, seen)]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen).toEqual([1]);
  });

  it('빈 쪽이 오면 거기서 멈춘다', async () => {
    const seen: number[] = [];
    const { result } = renderHookWithProviders(() => usePendingLots(77), {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/logistics/putaway-pending-lots',
          respond: (request) => {
            const at = Number(new URL(request.url).searchParams.get('page'));
            seen.push(at);

            return jsonResponse({
              items: at === 1 ? [lot(1)] : [],
              page: { page: at, size: 100, total: 500 },
            });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen).toEqual([1, 2]);
    expect(result.current.data?.items).toHaveLength(1);
  });
});
