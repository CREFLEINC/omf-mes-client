import { screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { renderWithProviders, jsonResponse } from '../../../test/api-harness';
import { useTakenLineSlots } from './line-day-plans';
import { useWeeklyPlanContext } from './weekly-plan-context';
const plan = (id: number, owner: number) => ({
  productionPlanId: id,
  productionOrderId: owner,
  planNo: `PP-${id}`,
  planDate: '2099-01-05',
  plannedQty: 10,
  uomId: 1,
  bomId: 1,
  routingId: 1,
  plannedLineId: 31,
  statusCode: 'CONFIRMED',
  confirmedAt: '2099-01-01',
  remarks: null,
});
const Probe = ({ enabled = true }: { enabled?: boolean }) => {
  const query = useWeeklyPlanContext(1, '2099-01-05', '2099-01-11', enabled, [101]);
  return (
    <div>
      {query.isError
        ? '조회 실패'
        : query.data?.map((p) => (
            <p key={p.productionPlanId}>
              {p.planNo} {p.orderNo}
            </p>
          ))}
    </div>
  );
};
describe('주간 전체 편성 조회', () => {
  it('현재 ERP W/O·다른 공장·취소 계획을 제외하며 기간으로 조회한다', async () => {
    const requests: Request[] = [];
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        requests.push(request);
        const url = new URL(request.url);
        const page = (items: unknown[]) =>
          jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
        if (url.pathname === '/planning/production-plans') {
          expect(url.searchParams.get('planDateFrom')).toBe('2099-01-05');
          return page([plan(1, 101), plan(2, 102), plan(3, 103), plan(4, 104)]);
        }
        if (url.pathname.startsWith('/planning/production-orders/')) {
          const id = Number(url.pathname.split('/').at(-1));
          return jsonResponse({
            productionOrderId: id,
            productionOrderNo: `ERP-${id}`,
            plantId: id === 103 ? 2 : 1,
            itemId: 1,
            statusCode: 'RECEIVED',
          });
        }
        if (url.pathname.startsWith('/mdm/items/'))
          return jsonResponse({ item: { itemCode: 'ITEM-1', itemName: '시험 품목' } });
        if (url.pathname === '/production/work-orders') {
          const id = Number(url.searchParams.get('productionOrderId'));
          return page([
            {
              productionPlanId: id === 104 ? 4 : 2,
              statusCode: id === 104 ? 'CANCELLED' : 'RELEASED',
            },
          ]);
        }
        throw new Error(url.pathname);
      },
    });
    expect(await screen.findByText('PP-2 ERP-102')).toBeVisible();
    expect(screen.queryByText(/PP-1|PP-3|PP-4/)).toBeNull();
    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });
  it('[편성 수정]으로 다시 편성 중이 된 계획은 작업지시가 모두 취소돼도 칸을 차지한다(2026-12-06)', async () => {
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        const page = (items: unknown[]) =>
          jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
        if (url.pathname === '/planning/production-plans')
          return page([{ ...plan(5, 105), statusCode: 'DRAFT', confirmedAt: null }]);
        if (url.pathname.startsWith('/planning/production-orders/'))
          return jsonResponse({
            productionOrderId: 105,
            productionOrderNo: 'ERP-105',
            plantId: 1,
            itemId: 1,
            statusCode: 'RECEIVED',
          });
        if (url.pathname.startsWith('/mdm/items/'))
          return jsonResponse({ item: { itemCode: 'ITEM-1', itemName: '시험 품목' } });
        if (url.pathname === '/production/work-orders')
          return page([{ productionPlanId: 5, statusCode: 'CANCELLED' }]);
        throw new Error(url.pathname);
      },
    });
    expect(await screen.findByText('PP-5 ERP-105')).toBeVisible();
  });
  it('전체 보기 전에는 조회하지 않는다', () => {
    let count = 0;
    renderWithProviders(<Probe enabled={false} />, {
      fetch: async () => {
        count++;
        return jsonResponse({});
      },
    });
    expect(count).toBe(0);
  });
  it('전체 편성 보기와 칸 점유가 같은 기간을 한 번만 받는다 — 오더마다 상세도 한 번(성능 점검 중-2)', async () => {
    const requests: string[] = [];
    const Both = () => {
      const context = useWeeklyPlanContext(1, '2099-01-05', '2099-01-11', true, [101]);
      const taken = useTakenLineSlots([1], '2099-01-05', '2099-01-11', [101]);
      return (
        <p>{context.data !== undefined && taken.data !== undefined ? '다 받음' : '받는 중'}</p>
      );
    };
    const { queryClient } = renderWithProviders(<Both />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        requests.push(url.pathname);
        const page = (items: unknown[]) =>
          jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
        if (url.pathname === '/planning/production-plans')
          return page([plan(1, 101), plan(2, 102)]);
        if (url.pathname.startsWith('/planning/production-orders/')) {
          const id = Number(url.pathname.split('/').at(-1));
          return jsonResponse({
            productionOrderId: id,
            productionOrderNo: `ERP-${id}`,
            plantId: 1,
            itemId: 1,
            statusCode: 'RECEIVED',
          });
        }
        if (url.pathname.startsWith('/mdm/items/'))
          return jsonResponse({ item: { itemCode: 'ITEM-1', itemName: '시험 품목' } });
        if (url.pathname === '/production/work-orders') return page([]);
        throw new Error(url.pathname);
      },
    });
    queryClient.setQueryDefaults(['production-plans'], { staleTime: 30_000 });

    expect(await screen.findByText('다 받음')).toBeVisible();
    expect(requests.filter((path) => path === '/planning/production-plans')).toHaveLength(1);
    expect(requests.filter((path) => path === '/planning/production-orders/102')).toHaveLength(1);
  });

  it('계획 줄에 오더 · 품목 · 「작업지시 모두 취소」가 실려 오면 오더마다 상세 · 품목 · 작업지시를 부르지 않는다', async () => {
    const asked: string[] = [];
    const served = (
      id: number,
      owner: number,
      extra: Partial<{
        statusCode: string;
        productionOrderStatusCode: string;
        allWorkOrdersCancelled: boolean;
        isMesInternal: boolean;
        erpOrderNo: string | null;
      }> = {},
    ) => ({
      ...plan(id, owner),
      productionOrderNo: `MES-${owner}`,
      productionOrderStatusCode: 'RECEIVED',
      isMesInternal: false,
      erpOrderNo: null,
      itemId: 1,
      itemCode: 'ITEM-1',
      itemName: '시험 품목',
      itemNameKo: null,
      itemNameVi: null,
      allWorkOrdersCancelled: false,
      ...extra,
    });
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        asked.push(url.pathname);
        if (url.pathname === '/planning/production-plans') {
          const items = [
            served(1, 101),
            served(2, 102),
            served(3, 103, { productionOrderStatusCode: 'CANCELLED' }),
            served(4, 104, { allWorkOrdersCancelled: true }),
            served(5, 105, { statusCode: 'DRAFT', allWorkOrdersCancelled: true }),
            served(6, 106, { isMesInternal: true, erpOrderNo: 'ERP-106' }),
          ];
          return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
        }
        throw new Error(url.pathname);
      },
    });

    expect(await screen.findByText('PP-2 MES-102')).toBeVisible();
    expect(screen.getByText('PP-5 MES-105')).toBeVisible();
    expect(screen.getByText('PP-6 ERP-106')).toBeVisible();
    expect(screen.queryByText(/PP-1 |PP-3 |PP-4 /)).toBeNull();
    expect(asked).toEqual(['/planning/production-plans']);
  });
});
