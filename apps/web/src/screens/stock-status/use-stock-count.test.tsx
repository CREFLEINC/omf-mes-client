import { act, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { countDetailBody, uncountedLineResponse } from '../stocktaking/fixtures';
import { COUNT_WATCH_INTERVAL_MS, countKeys } from '../stocktaking/queries';
import { toCountLineView } from '../stocktaking/types';
import type { CountLine } from './count-lines';
import { useStockCount } from './use-stock-count';

const COUNT_ID = 9001;
const LINE_ID = 9401;
const response = uncountedLineResponse({ inventoryCountLineId: LINE_ID, systemQty: 10 });
const line: CountLine = {
  ...toCountLineView(response),
  countedAt: null,
  currentQty: 10,
  adjustmentLockCode: null,
};

it('수량을 입력하면 입력한 시각과 그 순간의 재고를 함께 기억한다', async () => {
  const asked: URLSearchParams[] = [];
  const detail = countDetailBody({ inventoryCountId: COUNT_ID });
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/inventory/counts',
      respond: () =>
        jsonResponse({
          items: [detail.inventoryCount],
          page: { page: 1, size: 20, total: 1 },
        }),
    },
    {
      match: (request) => new URL(request.url).pathname.endsWith('/lines'),
      respond: (request) => {
        asked.push(new URL(request.url).searchParams);

        return jsonResponse({
          items: [{ ...response, currentQty: 7 }],
          page: { page: 1, size: 200, total: 1 },
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === `/inventory/counts/${String(COUNT_ID)}`,
      respond: () => jsonResponse(detail),
    },
  ]);
  const { result } = renderHookWithProviders(
    () => useStockCount({ enabled: true, warehouseId: 1 }),
    { fetch },
  );

  await waitFor(() => {
    expect(result.current.column.isActive).toBe(true);
  });
  act(() => {
    result.current.changeQty(line, '7');
  });

  const enteredAt = result.current.drafts[LINE_ID]?.enteredAt;
  expect(enteredAt).toBeDefined();
  await waitFor(() => {
    expect(result.current.drafts[LINE_ID]).toMatchObject({
      countedQty: '7',
      enteredAt,
      bookAtEntry: 7,
    });
  });
  expect(asked).toHaveLength(1);
  expect(asked[0]?.get('locationId')).toBe(String(line.locationId));
  expect(asked[0]?.get('itemId')).toBe(String(line.itemId));
  expect(asked[0]?.get('withCurrentQty')).toBe('true');
});

afterEach(() => {
  vi.useRealTimers();
});

it('다른 곳에서 센 내용은 새로 고치지 않아도 들어오고, 입력하는 동안에는 다시 읽지 않는다(omf-all-around#536)', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let version = 1;
  let detailReads = 0;
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/inventory/counts',
      respond: () =>
        jsonResponse({
          items: [countDetailBody({ inventoryCountId: COUNT_ID }).inventoryCount],
          page: { page: 1, size: 20, total: 1 },
        }),
    },
    {
      match: (request) => new URL(request.url).pathname.endsWith('/lines'),
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
    },
    {
      match: (request) => new URL(request.url).pathname === `/inventory/counts/${String(COUNT_ID)}`,
      respond: () => {
        detailReads += 1;

        return jsonResponse(
          countDetailBody(
            { inventoryCountId: COUNT_ID },
            { uncountedCount: version === 1 ? 3 : 0 },
          ),
          { headers: { ETag: `"${String(version)}"` } },
        );
      },
    },
  ]);
  const { result, queryClient } = renderHookWithProviders(
    () => useStockCount({ enabled: true, warehouseId: 1 }),
    { fetch },
  );

  await waitFor(() => {
    expect(result.current.column.detail?.summary.uncountedCount).toBe(3);
  });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

  await act(() => vi.advanceTimersByTimeAsync(COUNT_WATCH_INTERVAL_MS));
  expect(invalidate).not.toHaveBeenCalled();

  version = 2;
  await act(() => vi.advanceTimersByTimeAsync(COUNT_WATCH_INTERVAL_MS));
  await waitFor(() => {
    expect(result.current.column.detail?.summary.uncountedCount).toBe(0);
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: countKeys.linesOf(COUNT_ID) });

  act(() => {
    result.current.changeQty(line, '7');
  });
  const readsWhileTyping = detailReads;
  await act(() => vi.advanceTimersByTimeAsync(COUNT_WATCH_INTERVAL_MS * 3));
  expect(detailReads).toBe(readsWhileTyping);
});
