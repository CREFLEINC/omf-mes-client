// @vitest-environment jsdom

import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { ApiClientProvider } from '../../patterns/api-context';
import { DASHBOARD_REFRESH_INTERVAL_MS, useDashboardSummary } from './queries';

const summaryBody = {
  baseDate: '2026-10-16',
  plantId: 1,
  asOf: '2026-10-16T09:20:00+07:00',
  cards: [{ cardCode: 'PRODUCTION_QTY', label: '금일 총생산', value: 4321, unit: 'EA' }],
};

const isSummaryRequest = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === '/app/dashboard-summary';

describe('useDashboardSummary', () => {
  it('기간·공장을 질의로 실어 서버 집계를 부른다', async () => {
    const fetch = vi.fn(
      createStubFetch([{ match: isSummaryRequest, respond: () => jsonResponse(summaryBody) }]),
    );

    const { result } = renderHookWithProviders(
      () => useDashboardSummary({ dateFrom: '2026-10-10', dateTo: '2026-10-16', plantId: 1 }),
      { fetch },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(fetch.mock.calls[0]![0].url);
    expect(url.searchParams.get('dateFrom')).toBe('2026-10-10');
    expect(url.searchParams.get('dateTo')).toBe('2026-10-16');
    expect(url.searchParams.has('baseDate')).toBe(false);
    expect(url.searchParams.get('plantId')).toBe('1');
    expect(result.current.data?.cards[0]).toMatchObject({
      cardCode: 'PRODUCTION_QTY',
      value: 4321,
    });
  });

  it('조건이 비어 있어도 부른다 — 날짜·공장은 서버가 정한다', async () => {
    const fetch = vi.fn(
      createStubFetch([{ match: isSummaryRequest, respond: () => jsonResponse(summaryBody) }]),
    );

    const { result } = renderHookWithProviders(() => useDashboardSummary({}), { fetch });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const url = new URL(fetch.mock.calls[0]![0].url);
    expect([...url.searchParams.keys()]).toEqual([]);
  });
});

describe('useDashboardSummary — 화면에 다시 들어올 때', () => {
  it('앱 기본 신선도 안이어도 다시 부른다', async () => {
    const fetch = vi.fn(
      createStubFetch([{ match: isSummaryRequest, respond: () => jsonResponse(summaryBody) }]),
    );

    const first = renderHookWithProviders(() => useDashboardSummary({}), { fetch });
    const { queryClient, apiClient } = first;
    queryClient.setDefaultOptions({
      queries: { ...queryClient.getDefaultOptions().queries, staleTime: 30_000 },
    });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    first.unmount();

    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(ApiClientProvider, { client: apiClient, children }),
      );
    renderHook(() => useDashboardSummary({}), { wrapper });

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });
});

describe('useDashboardSummary — 주기 자동 갱신', () => {
  afterEach(() => {
    vi.useRealTimers();
    focusManager.setFocused(undefined);
  });

  it('주기마다 서버 집계를 다시 부른다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetch = vi.fn(
      createStubFetch([{ match: isSummaryRequest, respond: () => jsonResponse(summaryBody) }]),
    );

    const { result } = renderHookWithProviders(() => useDashboardSummary({}), { fetch });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DASHBOARD_REFRESH_INTERVAL_MS - 1_000);
    });
    expect(fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it('지난 기간(live: false)이면 주기가 와도 다시 부르지 않는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetch = vi.fn(
      createStubFetch([{ match: isSummaryRequest, respond: () => jsonResponse(summaryBody) }]),
    );

    const { result } = renderHookWithProviders(
      () => useDashboardSummary({ dateFrom: '2026-10-01', dateTo: '2026-10-07' }, { live: false }),
      { fetch },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DASHBOARD_REFRESH_INTERVAL_MS * 2);
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('탭이 숨겨진 동안에는 주기가 와도 다시 부르지 않는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetch = vi.fn(
      createStubFetch([{ match: isSummaryRequest, respond: () => jsonResponse(summaryBody) }]),
    );

    const { result, queryClient } = renderHookWithProviders(() => useDashboardSummary({}), {
      fetch,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryCache().getAll()[0]?.options).not.toMatchObject({
      refetchIntervalInBackground: true,
    });

    act(() => {
      focusManager.setFocused(false);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DASHBOARD_REFRESH_INTERVAL_MS * 2);
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
