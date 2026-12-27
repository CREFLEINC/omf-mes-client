import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useCancellableCutOffCount, useCancellableIssues } from './issue-cancel-queries';
import { useScanPostCutOffCount, useScanPostIssues } from './scan-post-queries';

const WAREHOUSE_ID = 3001;
const PAGE_ROWS = 200;

const pagedIssues = (total: number, seen: URLSearchParams[]) =>
  createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/logistics/goods-issues',
      respond: (request) => {
        const { searchParams } = new URL(request.url);
        const pageNo = Number(searchParams.get('page') ?? '1');
        const start = (pageNo - 1) * PAGE_ROWS;
        const count = Math.max(0, Math.min(PAGE_ROWS, total - start));

        seen.push(searchParams);

        return jsonResponse({
          items: Array.from({ length: count }, (_, index) => ({
            goodsIssueId: start + index + 1,
          })),
          page: { page: pageNo, size: PAGE_ROWS, total },
        });
      },
    },
  ]);

describe('취소할 출고가 한 쪽을 넘을 때', () => {
  it('같은 조건으로 끝 쪽까지 받는다', async () => {
    const seen: URLSearchParams[] = [];

    const { result } = renderHookWithProviders(
      () => ({
        issues: useCancellableIssues(WAREHOUSE_ID),
        cutOffCount: useCancellableCutOffCount(WAREHOUSE_ID),
      }),
      { fetch: pagedIssues(450, seen) },
    );

    await waitFor(() => {
      expect(result.current.issues.isSuccess).toBe(true);
    });
    expect(seen.map((each) => each.get('page'))).toEqual(['1', '2', '3']);
    expect(
      seen.every(
        (each) =>
          each.get('size') === '200' &&
          each.get('sourceWarehouseId') === String(WAREHOUSE_ID) &&
          each.get('sourceDocumentTypeCode') === 'PICKING_ORDER' &&
          each.get('awaitingShopfloorReceiptOnly') === 'true' &&
          each.get('sort') === 'issuedAt,desc',
      ),
    ).toBe(true);
    expect(result.current.issues.data).toHaveLength(450);
    expect(result.current.issues.data?.at(-1)?.goodsIssueId).toBe(450);
    expect(result.current.cutOffCount).toBeNull();
  });
});

describe('출고할 반품, 폐기가 한 쪽을 넘을 때', () => {
  it('같은 조건으로 끝 쪽까지 받는다', async () => {
    const seen: URLSearchParams[] = [];

    const { result } = renderHookWithProviders(() => useScanPostIssues(WAREHOUSE_ID), {
      fetch: pagedIssues(230, seen),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen.map((each) => each.get('page'))).toEqual(['1', '2']);
    expect(
      seen.every(
        (each) =>
          each.get('size') === '200' &&
          each.get('awaitingScanPostOnly') === 'true' &&
          each.get('sort') === 'issuedAt,asc',
      ),
    ).toBe(true);
    expect(result.current.data).toHaveLength(230);
  });

  it('상한까지 받고도 남으면 받은 건수를 알린다', async () => {
    const seen: URLSearchParams[] = [];

    const { result } = renderHookWithProviders(() => useScanPostCutOffCount(WAREHOUSE_ID), {
      fetch: pagedIssues(2300, seen),
    });

    await waitFor(() => {
      expect(result.current).toBe(2000);
    });
    expect(seen).toHaveLength(10);
  });
});
