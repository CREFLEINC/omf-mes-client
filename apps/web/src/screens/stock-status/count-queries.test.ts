// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { stockAdjustKeys } from '../stock-adjust/queries';
import { countDetailBody, countLineResponse } from '../stocktaking/fixtures';
import { toCountDetailView } from '../stocktaking/types';
import { useAdjustableVariance } from './count-queries';

describe('useAdjustableVariance — 실사 정보 [재고 조정](omf-all-around#451)', () => {
  const COUNT = 9001;

  it('처음 그릴 때 한 번만 읽고, 저장 · 조정이 조회 키를 무효화하면 다시 읽는다', async () => {
    let calls = 0;
    const fetch = createStubFetch([
      {
        match: (request) =>
          new URL(request.url).pathname === `/inventory/counts/${String(COUNT)}/lines`,
        respond: () => {
          calls += 1;

          return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
        },
      },
    ]);
    const detail = toCountDetailView(
      countDetailBody({ inventoryCountId: COUNT }, { varianceCount: 2 }),
    );
    const { result, rerender, queryClient } = renderHookWithProviders(
      () => useAdjustableVariance(detail, true),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
    rerender();
    expect(calls).toBe(1);

    await queryClient.invalidateQueries({ queryKey: stockAdjustKeys.varianceLines(COUNT) });
    await waitFor(() => {
      expect(calls).toBe(2);
    });
  });
});
