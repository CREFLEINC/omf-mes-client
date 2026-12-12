import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useLinkCandidates } from './queries';

const order = (id: number, overrides: Record<string, unknown> = {}) => ({
  productionOrderId: id,
  productionOrderNo: `SYN-PO-${String(id)}`,
  erpOrderNo: `SYN-ERP-${String(id)}`,
  erpOperationNo: '10',
  statusCode: 'RECEIVED',
  uomId: 1,
  itemId: 8001,
  plantId: 4,
  orderQty: 100,
  plannedStartDate: '2026-12-14',
  ...overrides,
});

describe('useLinkCandidates — 작업지시 후보는 서버가 등록으로 거른다', () => {
  it('등록 번호 조건을 품목 · 공장과 함께 보내고, 받은 후보를 화면 규칙으로 한 번 더 거른다', async () => {
    const asked: URLSearchParams[] = [];
    const { result } = renderHookWithProviders(
      () =>
        useLinkCandidates('productionOrder', {
          stockDirectRegistrationId: 5001,
          plantId: 4,
          itemId: 8001,
          uomId: 1,
          uomCode: 'EA',
          quantity: 10,
        }),
      {
        fetch: async (request) => {
          const url = new URL(request.url);
          asked.push(url.searchParams);
          const items = [order(1), order(2, { statusCode: 'CANCELLED' })];
          return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
        },
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((candidate) => candidate.id)).toEqual([1]);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.get('stockDirectRegistrationLinkFor')).toBe('5001');
    expect(asked[0]?.get('itemId')).toBe('8001');
    expect(asked[0]?.get('plantId')).toBe('4');
  });

  it('같은 품목이라도 등록이 다르면 후보를 따로 받는다(서버가 등록마다 다르게 거른다)', async () => {
    const asked: string[] = [];
    const row = (id: number) => ({
      stockDirectRegistrationId: id,
      plantId: 4,
      itemId: 8001,
      uomId: 1,
      uomCode: 'EA',
      quantity: 10,
    });
    const { result } = renderHookWithProviders(
      () => [
        useLinkCandidates('productionOrder', row(5001)),
        useLinkCandidates('productionOrder', row(5002)),
      ],
      {
        fetch: async (request) => {
          asked.push(new URL(request.url).searchParams.get('stockDirectRegistrationLinkFor') ?? '');
          return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
        },
      },
    );

    await waitFor(() => expect(result.current.every((query) => query.isSuccess)).toBe(true));
    expect([...asked].sort()).toEqual(['5001', '5002']);
  });
});
