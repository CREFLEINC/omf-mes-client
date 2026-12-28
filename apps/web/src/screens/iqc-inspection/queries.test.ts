// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { EMPTY_FILTERS, toListQuery } from './filters';
import { queueResponse } from './fixtures';
import { useInspectionQueue, useMeasurements } from './queries';

const queueRoute = (capture?: (request: Request) => void) => ({
  match: (request: Request) => new URL(request.url).pathname === '/quality/inspection-requests',
  respond: (request: Request) => {
    capture?.(request);
    return jsonResponse(queueResponse());
  },
});

describe('useInspectionQueue', () => {
  it('조건이 없으면 쪽과 크기만 보낸다 — 기간을 싣지 않는다', async () => {
    let sent: URL | undefined;

    const { result } = renderHookWithProviders(
      () => useInspectionQueue(toListQuery(EMPTY_FILTERS, 1)),
      {
        fetch: createStubFetch([
          queueRoute((request) => {
            sent = new URL(request.url);
          }),
        ]),
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(sent?.searchParams.get('inspectionTypeCode')).toBe('IQC');
    expect(sent?.searchParams.get('pendingOnly')).toBe('true');
    expect(sent?.searchParams.get('page')).toBe('1');
    expect(sent?.searchParams.get('size')).toBe('100');
    expect(sent?.searchParams.has('requestedFrom')).toBe(false);
    expect(sent?.searchParams.has('requestedTo')).toBe(false);
    expect(sent?.searchParams.has('statusCode')).toBe(false);
  });

  it('채운 조건을 질의로 싣는다', async () => {
    let sent: URL | undefined;

    const { result } = renderHookWithProviders(
      () =>
        useInspectionQueue(
          toListQuery(
            {
              itemId: 2001,
              supplierId: 3003,
              keyword: 'IR',
              pendingOnly: true,
              statusCode: null,
              overallJudgmentCode: null,
            },
            2,
          ),
        ),
      {
        fetch: createStubFetch([
          queueRoute((request) => {
            sent = new URL(request.url);
          }),
        ]),
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(sent?.searchParams.get('itemId')).toBe('2001');
    expect(sent?.searchParams.get('supplierId')).toBe('3003');
    expect(sent?.searchParams.get('q')).toBe('IR');
    expect(sent?.searchParams.get('page')).toBe('2');
  });
});

describe('useMeasurements — 서버가 한 번에 주는 양을 넘는 측정값', () => {
  it('첫 쪽에서 멈추지 않고 전체 건수에 닿을 때까지 다음 쪽을 읽는다', async () => {
    const SERVER_PAGE_LIMIT = 200;
    const TOTAL = 260;
    const askedPages: number[] = [];

    const { result } = renderHookWithProviders(() => useMeasurements(71), {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === '/quality/inspection-results/71/measurements',
          respond: (request: Request) => {
            const page = Number(new URL(request.url).searchParams.get('page'));
            const from = (page - 1) * SERVER_PAGE_LIMIT;
            const count = Math.max(0, Math.min(SERVER_PAGE_LIMIT, TOTAL - from));

            askedPages.push(page);

            return jsonResponse({
              items: Array.from({ length: count }, (_, index) => ({
                inspectionMeasurementId: from + index + 1,
              })),
              page: { page, size: SERVER_PAGE_LIMIT, total: TOTAL },
            });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(TOTAL);
    });
    expect(askedPages).toEqual([1, 2]);
    expect(result.current.data?.at(-1)).toMatchObject({ inspectionMeasurementId: TOTAL });
  });
});
