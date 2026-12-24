import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { EMPTY_FILTERS, type QueueFilters } from './filters';
import { QueueDetailFilters } from './queue-detail-filters';
const more = messages.common.filterMore;

const ITEM = { itemId: 3003, itemCode: 'SAMPLE-FG-01', itemName: '합성 제품 가', isActive: true };

const stubFetch = createStubFetch([
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/items/3003',
    respond: () => jsonResponse({ item: ITEM, editability: {} }),
  },
]);

const APPLIED: QueueFilters = { ...EMPTY_FILTERS, itemId: 3003, keyword: 'IR-OQC' };

const renderFilters = (filters: QueueFilters = EMPTY_FILTERS) => {
  const onApply = vi.fn();
  renderWithProviders(<QueueDetailFilters filters={filters} onApply={onApply} />, {
    fetch: stubFetch,
  });
  return { onApply, user: userEvent.setup() };
};

describe('QueueDetailFilters — 조건 더보기(OQC)', () => {
  it('칩의 × 는 그 조건만 풀어 바로 조회한다', async () => {
    const { onApply, user } = renderFilters(APPLIED);

    await user.click(screen.getByRole('button', { name: more.remove('품목') }));

    expect(onApply).toHaveBeenCalledWith({ ...APPLIED, itemId: null });
  });
});
