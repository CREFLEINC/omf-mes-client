import { act, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { countDetailBody, uncountedLineResponse } from '../stocktaking/fixtures';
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
