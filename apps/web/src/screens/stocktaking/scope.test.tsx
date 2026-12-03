import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StockScopeContext, type StockScope } from '../../patterns/stock-scope';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useInventoryCounts } from './queries';

const List = () => {
  useInventoryCounts({});
  return null;
};

/** 실사 목록이 무엇을 물었는지 남긴다. */
const renderList = (scope: StockScope | null) => {
  const sent: Request[] = [];
  const stub = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/inventory/counts',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
    },
  ]);
  renderWithProviders(
    scope === null ? (
      <List />
    ) : (
      <StockScopeContext.Provider value={scope}>
        <List />
      </StockScopeContext.Provider>
    ),
    {
      fetch: async (request) => {
        sent.push(request.clone());
        return stub(request);
      },
    },
  );

  return sent;
};

/** 재고실사는 메뉴 범위의 품목유형만 다룬다(omf-all-around#375). */
describe('재고실사 — 메뉴 범위', () => {
  it('제품 재고 관리에서 열면 제품 · 상품 실사만 묻는다', async () => {
    const sent = renderList('product');

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(new URL(sent[0]?.url ?? 'http://api.test').searchParams.get('itemTypeCode')).toBe(
      'FINISHED,MERCHANDISE',
    );
  });

  it('자재 재고 관리에서 열면 원자재 · 부자재 실사만 묻는다', async () => {
    const sent = renderList('material');

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(new URL(sent[0]?.url ?? 'http://api.test').searchParams.get('itemTypeCode')).toBe(
      'RAW_MATERIAL,SUBSIDIARY_MATERIAL',
    );
  });

  it('범위 없이 열면 품목유형을 싣지 않는다', async () => {
    const sent = renderList(null);

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(new URL(sent[0]?.url ?? 'http://api.test').searchParams.has('itemTypeCode')).toBe(false);
  });
});
