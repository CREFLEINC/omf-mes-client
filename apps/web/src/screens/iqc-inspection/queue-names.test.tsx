import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useQueueNames } from './reference-lookup';
import type { InspectionQueueRow } from './types';

const row = (overrides: Partial<InspectionQueueRow>): InspectionQueueRow => ({
  inspectionRequestId: 1,
  inspectionRequestNo: 'SYN-IR-1',
  inspectionTypeCode: 'IQC',
  statusCode: 'REQUESTED',
  lotId: 7001,
  itemId: 8001,
  targetQty: 10,
  requestedAt: '2026-12-12T09:00:00+09:00',
  isFourMChange: false,
  skipBasisCode: null,
  uomId: 1,
  inbound: null,
  ...overrides,
});

describe('useQueueNames — 줄에 실린 품목 · LOT · 공급사', () => {
  it('실려 온 줄은 따로 부르지 않고, 실려 오지 않은 줄만 품목 · LOT 을 부른다', async () => {
    const asked: string[] = [];
    const { result } = renderHookWithProviders(
      () =>
        useQueueNames([
          row({
            served: {
              item: { code: 'SYN-ITEM-1', name: 'Synthetic', nameKo: '합성 자재 가', nameVi: null },
              lotNo: 'SYN-LOT-1',
              supplierName: '합성 공급사',
            },
          }),
          row({ inspectionRequestId: 2, lotId: 7002, itemId: 8002 }),
        ]),
      {
        fetch: async (request) => {
          const path = new URL(request.url).pathname;
          asked.push(path);
          if (path === '/mdm/items/8002') {
            return jsonResponse({
              item: { itemId: 8002, itemCode: 'SYN-ITEM-2', itemName: '합성 자재 나' },
            });
          }
          return jsonResponse({ lot: { lotId: 7002, lotNo: 'SYN-LOT-2', inboundLotId: null } });
        },
      },
    );

    const names = () => result.current;
    expect(names().itemNames.labelOf(8001)).toBe('SYN-ITEM-1 · 합성 자재 가');
    expect(names().lotNumbers.labelOf(7001)).toBe('SYN-LOT-1');
    expect(names().suppliers.labelOf(7001)).toBe('합성 공급사');
    await waitFor(() => expect(names().lotNumbers.labelOf(7002)).toBe('SYN-LOT-2'));
    await waitFor(() => expect(names().itemNames.labelOf(8002)).toBe('SYN-ITEM-2 · 합성 자재 나'));
    expect(asked.some((path) => path.endsWith('/8001') || path.endsWith('/7001'))).toBe(false);
  });

  it('공급사가 없다고 실려 온 줄은 「—」로 두고 LOT 으로 공급사를 찾지 않는다', () => {
    const asked: string[] = [];
    const { result } = renderHookWithProviders(
      () =>
        useQueueNames([
          row({
            served: {
              item: { code: 'SYN-ITEM-1', name: '합성', nameKo: null, nameVi: null },
              lotNo: 'SYN-LOT-1',
              supplierName: null,
            },
          }),
        ]),
      {
        fetch: async (request) => {
          asked.push(new URL(request.url).pathname);
          return jsonResponse({});
        },
      },
    );

    expect(result.current.suppliers.labelOf(7001)).toBe('—');
    expect(asked).toEqual([]);
  });
});
