import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useReworkWorkOrders } from './queries';

const Probe = () => {
  const { planned } = useReworkWorkOrders();
  return (
    <p>{planned.data === undefined ? '받는 중' : `계획 ${String(planned.data.items.length)}`}</p>
  );
};

describe('useReworkWorkOrders', () => {
  it('계획 상태의 재작업 작업지시가 한 쪽을 넘으면 다음 쪽까지 받는다', async () => {
    const planned: URL[] = [];
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        const page = Number(url.searchParams.get('page'));
        const size = Number(url.searchParams.get('size'));
        if (url.searchParams.get('statusCode') !== 'PLANNED')
          return jsonResponse({ items: [], page: { page, size, total: 0 } });
        planned.push(url);
        const count = page === 1 ? size : 5;
        return jsonResponse({
          items: Array.from({ length: count }, (_, index) => ({
            workOrderId: (page - 1) * size + index + 1,
          })),
          page: { page, size, total: size + 5 },
        });
      },
    });

    expect(await screen.findByText('계획 205')).toBeVisible();
    expect(planned.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
  });
});
