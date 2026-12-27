import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useAffectedWorkOrders, useChangeNotifications } from './queries';

const Probe = () => {
  const notifications = useChangeNotifications();
  const workOrders = useAffectedWorkOrders(9);
  if (notifications.data === undefined || workOrders.data === undefined) return <p>받는 중</p>;
  return (
    <p>
      알림 {notifications.data.items.length} 작업지시 {workOrders.data.length}
    </p>
  );
};

describe('ERP W/O 변경 확인 조회', () => {
  it('변경 알림과 영향 작업지시가 한 쪽을 넘으면 다음 쪽까지 받는다', async () => {
    const asked: URL[] = [];
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        asked.push(url);
        const page = Number(url.searchParams.get('page'));
        const size = Number(url.searchParams.get('size'));
        const count = page === 1 ? size : 2;
        const idOf = (index: number) => (page - 1) * size + index + 1;
        return jsonResponse({
          items: Array.from({ length: count }, (_, index) =>
            url.pathname === '/planning/production-orders'
              ? { productionOrderId: idOf(index) }
              : { workOrderId: idOf(index) },
          ),
          page: { page, size, total: size + 2 },
        });
      },
    });

    expect(await screen.findByText('알림 202 작업지시 202')).toBeVisible();
    const pagesOf = (pathname: string) =>
      asked.filter((url) => url.pathname === pathname).map((url) => url.searchParams.get('page'));
    expect(pagesOf('/planning/production-orders')).toEqual(['1', '2']);
    expect(pagesOf('/production/work-orders')).toEqual(['1', '2']);
  });
});
