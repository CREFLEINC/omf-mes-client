import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { usePurchaseOrderLines } from './queries';

const SERVER_DEFAULT_SIZE = 50;
const LINE_COUNT = 230;

const LINES = Array.from({ length: LINE_COUNT }, (_, index) => ({
  purchaseOrderLineId: 9000 + index,
  purchaseOrderId: 7102,
  lineNo: index + 1,
}));

describe('usePurchaseOrderLines — 라인이 한 쪽을 넘는 발주', () => {
  it('다음 쪽까지 읽어 뒤쪽 라인도 받고, 쪽마다 완료된 라인을 함께 묻는다', async () => {
    const asked: URLSearchParams[] = [];
    const pagedLines: StubFetch = async (request) => {
      const params = new URL(request.url).searchParams;
      const page = Number(params.get('page') ?? '1');
      const size = Number(params.get('size') ?? String(SERVER_DEFAULT_SIZE));
      const start = (page - 1) * size;

      asked.push(params);

      return jsonResponse({
        items: LINES.slice(start, start + size),
        page: { page, size, total: LINE_COUNT },
      });
    };

    const { result } = renderHookWithProviders(() => usePurchaseOrderLines(7102), {
      fetch: pagedLines,
    });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(result.current.data?.items).toHaveLength(LINE_COUNT);
    expect(result.current.data?.items.at(-1)?.lineNo).toBe(LINE_COUNT);
    expect(asked.map((params) => [params.get('page'), params.get('openOnly')])).toEqual([
      ['1', 'false'],
      ['2', 'false'],
    ]);
  });
});
