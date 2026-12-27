// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useReceiptLines } from './queries';

const WORK_ORDER_ID = 501;

const receiptOf = (shopfloorReceiptId: number) => ({
  shopfloorReceiptId,
  shopfloorReceiptNo: `SR-${shopfloorReceiptId}`,
  receivedAt: '2026-12-27T08:00:00+07:00',
});

const lineOf = (shopfloorReceiptId: number) => ({
  shopfloorReceiptLineId: shopfloorReceiptId * 10,
  itemId: 9,
  lotId: shopfloorReceiptId * 100,
  issuedQty: 5,
  receivedQty: 5,
  varianceQty: 0,
  uomId: 1,
});

describe('useReceiptLines — 수령 내역이 한 쪽을 넘는 작업지시', () => {
  it('뒤쪽 수령 내역의 자재까지 받은 자재로 센다', async () => {
    const RECEIPT_IDS = [1, 2, 3];
    const PER_PAGE = 2;
    const askedPages: number[] = [];

    const { result } = renderHookWithProviders(() => useReceiptLines(WORK_ORDER_ID), {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === '/logistics/shopfloor-receipts',
          respond: (request: Request) => {
            const page = Number(new URL(request.url).searchParams.get('page') ?? '1');

            askedPages.push(page);

            return jsonResponse({
              items: RECEIPT_IDS.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(receiptOf),
              page: { page, size: PER_PAGE, total: RECEIPT_IDS.length },
            });
          },
        },
        {
          match: (request: Request) =>
            /^\/logistics\/shopfloor-receipts\/\d+$/.test(new URL(request.url).pathname),
          respond: (request: Request) => {
            const shopfloorReceiptId = Number(new URL(request.url).pathname.split('/').at(-1));

            return jsonResponse({
              shopfloorReceipt: receiptOf(shopfloorReceiptId),
              lines: [lineOf(shopfloorReceiptId)],
            });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.lines.map((line) => line.lotId)).toEqual([100, 200, 300]);
    });
    expect(askedPages).toEqual([1, 2]);
  });
});
