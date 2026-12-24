// @vitest-environment jsdom

import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { useProductionPlanEditorSession } from './editor-session';

const productionPlan = (productionPlanId: number, productionOrderId = 701, plannedQty = 50) => ({
  productionPlanId,
  productionOrderId,
  planNo: `PLAN-${String(productionPlanId)}`,
  planDate: '2026-08-26',
  plannedQty,
  uomId: 8101,
  bomId: 8201,
  routingId: 8301,
  plannedLineId: null,
  plannedShiftId: null,
  statusCode: 'DRAFT',
  confirmedAt: null,
  remarks: null,
  versionNo: 1,
});

const defaults = {
  planDate: '2026-08-27',
  plannedQty: '25',
  bomId: '8201',
  routingId: '8301',
};

describe('useProductionPlanEditorSession', () => {
  it('전체 쪽을 읽은 뒤 모든 서버 계획을 편집 행으로 연결한다', async () => {
    const requests: URL[] = [];
    const fetch: StubFetch = async (request) => {
      const url = new URL(request.url);
      requests.push(url);
      const page = Number(url.searchParams.get('page') ?? '1');
      return jsonResponse({
        items: [productionPlan(page === 1 ? 501 : 502)],
        page: { page, size: 1, total: 2 },
      });
    };
    const { result } = renderHookWithProviders(() => useProductionPlanEditorSession(701), {
      fetch,
    });

    await waitFor(() => expect(result.current.rows).toHaveLength(2));

    expect(result.current.isHydrated).toBe(true);
    expect(result.current.rows.map((row) => row.key)).toEqual(['plan-501', 'plan-502']);
    expect(requests.map((url) => url.searchParams.get('page'))).toEqual([null, '2']);
    expect(requests.every((url) => url.searchParams.get('productionOrderId') === '701')).toBe(true);
    expect(requests.every((url) => url.searchParams.get('size') === '100')).toBe(true);
  });

  it('같은 P/O 재조회에는 미저장 행을 보존한다', async () => {
    let plannedQty = 50;
    let requests = 0;
    const fetch: StubFetch = async () => {
      requests += 1;
      return jsonResponse({
        items: [productionPlan(501, 701, plannedQty)],
        page: { page: 1, size: 100, total: 1 },
      });
    };
    const { result, queryClient } = renderHookWithProviders(
      () => useProductionPlanEditorSession(701),
      { fetch },
    );
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    act(() => result.current.change('plan-501', 'plannedQty', '60'));
    act(() => result.current.add(defaults));

    plannedQty = 55;
    await act(() => queryClient.invalidateQueries({ queryKey: ['production-plans'] }));
    await waitFor(() => expect(requests).toBe(2));
    await waitFor(() => expect(result.current.plans.data?.items[0]?.plannedQty).toBe(55));

    expect(result.current.rows.map((row) => row.draft.plannedQty)).toEqual(['60', '25']);
  });
});
