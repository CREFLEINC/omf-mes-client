import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { EMPTY_FILTERS, type QueueFilters } from './filters';
import { QueueDetailFilters } from './queue-detail-filters';
const more = messages.common.filterMore;

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const ITEM = { itemId: 1001, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가', isActive: true };
const PARTNER = {
  partnerId: 2002,
  partnerCode: 'SAMPLE-SUP-01',
  partnerName: '합성 공급사 가',
  isActive: true,
};

const stubFetch = createStubFetch([
  {
    match: (request) => isGet(request, '/mdm/items/1001'),
    respond: () => jsonResponse({ item: ITEM, editability: {} }),
  },
  {
    match: (request) => isGet(request, '/mdm/partners/2002'),
    respond: () => jsonResponse(PARTNER),
  },
  {
    match: (request) => isGet(request, '/mdm/code-values'),
    respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
  },
]);

const renderFilters = (filters: QueueFilters = EMPTY_FILTERS) => {
  const onApply = vi.fn();
  renderWithProviders(<QueueDetailFilters filters={filters} onApply={onApply} />, {
    fetch: stubFetch,
  });
  return { onApply, user: userEvent.setup() };
};

const APPLIED: QueueFilters = {
  ...EMPTY_FILTERS,
  itemId: 1001,
  supplierId: 2002,
  keyword: 'IR-1',
};

describe('QueueDetailFilters — 조건 더보기', () => {
  it('칩의 × 는 그 조건만 풀어 바로 조회한다', async () => {
    const { onApply, user } = renderFilters(APPLIED);

    await user.click(screen.getByRole('button', { name: more.remove('공급사') }));

    expect(onApply).toHaveBeenCalledWith({ ...APPLIED, supplierId: null });
  });
});
