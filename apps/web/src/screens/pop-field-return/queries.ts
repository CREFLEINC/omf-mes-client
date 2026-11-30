import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { IssuedLotRow } from './lines';

/**
 * P-02-16 반납 처리의 읽기(피처 020 계약 §4 · §6).
 *
 * | 무엇 | 경로 |
 * | --- | --- |
 * | W/O 고르기 — 진행 중 · 마감(최종 마감 전) | `GET /production/work-orders?open=true` · `?statusCode=CLOSED&finalized=false` |
 * | 고른 W/O | `GET /production/work-orders/{id}` |
 * | 그 W/O 로 나간 자재 LOT(반납 가능 양) | `GET /production/work-orders/{id}/issued-lots`(`can_return_material`) |
 */

type WorkOrder = components['schemas']['WorkOrder'];

export const fieldReturnKeys = {
  all: ['field-return'] as const,
  workOrders: (q: string) => ['field-return', 'work-orders', q] as const,
  workOrder: (workOrderId: number) => ['field-return', 'work-order', workOrderId] as const,
  lots: (workOrderId: number) => ['field-return', 'lots', workOrderId] as const,
};

const WORK_ORDER_PAGE_SIZE = 20;

/**
 * 고를 W/O — 진행 중(배포됐고 끝나지 않음)과 마감(최종 마감 전)을 함께, 번호 일부(`q`)로 거른다. 두 축이라 두 번
 * 묻고 합친다(서버가 한 질의로 받지 않는다).
 */
export const useFieldReturnWorkOrders = (q: string) => {
  const { client } = useApiClient();
  const query = q.trim();

  return useQuery({
    queryKey: fieldReturnKeys.workOrders(query),
    queryFn: async (): Promise<WorkOrder[]> => {
      const common = { ...(query === '' ? {} : { q: query }), page: 1, size: WORK_ORDER_PAGE_SIZE };
      const [closed, open] = await Promise.all([
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: { query: { statusCode: 'CLOSED', finalized: false, ...common } },
          }),
        ),
        runRequest(() =>
          client.GET('/production/work-orders', { params: { query: { open: true, ...common } } }),
        ),
      ]);
      const seen = new Set<number>();
      return [...closed.items, ...open.items].filter((item) => {
        if (seen.has(item.workOrderId)) return false;
        seen.add(item.workOrderId);
        return true;
      });
    },
  });
};

export const useFieldReturnWorkOrder = (workOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.workOrder(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      ),
  });
};

export const useFieldReturnLots = (workOrderId: number | null, enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.lots(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async (): Promise<IssuedLotRow[]> => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      );
      return data.items;
    },
  });
};
