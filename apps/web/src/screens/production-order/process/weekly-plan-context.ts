import { displayErpOrderNo } from '../types';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@omf-mes/api-client';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { toProductionPlanFact } from '../../production-plan/queries';
import type { ProductionPlanFact } from '../../production-plan/types';
export interface WeeklyContextPlan extends ProductionPlanFact {
  orderNo: string;
  /** 그 계획 ERP W/O 의 품목 — 자동 분배가 앞 칸과 품목이 같은지(생산 전환) 볼 때 쓴다. */
  itemId: number;
  itemCode: string;
  itemName: string;
}
/**
 * 한 공장의 다른 ERP W/O 계획(기간 안 · 취소 빼고). 주간 편성의 「전체 편성 보기」와 분배의 라인 · 날짜 겹침 검사가 함께 쓴다.
 * `excluded` 는 화면이 편집 중인 ERP W/O 다 — 그 계획은 화면의 편집 행으로 본다.
 */
export const fetchOtherOrderPlans = async (
  client: ApiClient['client'],
  plantId: number,
  from: string,
  to: string,
  excluded: readonly number[],
): Promise<WeeklyContextPlan[]> => {
  const plans = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/planning/production-plans', {
        /* 공장으로 먼저 거른다(서버 #1214). 아래 ERP W/O 공장 비교는 그대로 둔다. */
        params: { query: { plantId, planDateFrom: from, planDateTo: to, page, size } },
      }),
    ),
  );
  if (plans.truncated) throw new Error('전체 편성 목록을 모두 조회하지 못했습니다.');
  const candidates = plans.items.filter(
    (plan) =>
      !excluded.includes(plan.productionOrderId) && plan.planDate >= from && plan.planDate <= to,
  );
  const groups = await Promise.all(
    [...new Set(candidates.map((plan) => plan.productionOrderId))].map(async (id) => {
      const order = await runRequest(() =>
        client.GET('/planning/production-orders/{productionOrderId}', {
          params: { path: { productionOrderId: id } },
        }),
      );
      if (order.plantId !== plantId || order.statusCode === 'CANCELLED') return [];
      const [item, workOrders] = await Promise.all([
        runRequest(() =>
          client.GET('/mdm/items/{itemId}', { params: { path: { itemId: order.itemId } } }),
        ),
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/production/work-orders', {
              params: { query: { productionOrderId: id, page, size } },
            }),
          ),
        ),
      ]);
      if (workOrders.truncated) throw new Error('작업지시 취소 상태를 모두 확인하지 못했습니다.');
      return candidates
        .filter((plan) => plan.productionOrderId === id)
        .filter((plan) => {
          const work = workOrders.items.filter(
            (work) => work.productionPlanId === plan.productionPlanId,
          );
          /*
           * 작업지시가 모두 취소된 계획은 뺀다 — 단 [편성 수정]으로 다시 편성 중(DRAFT)이 된 계획은 작업지시가 취소돼도 칸을
           * 그대로 차지한다(서버도 겹침으로 막는다 · 사용자 지시 2026-12-06 「미리보기에 이미 배치된 계획이 안 보임」).
           */
          return (
            plan.statusCode !== 'CANCELLED' &&
            (plan.statusCode === 'DRAFT' ||
              !(work.length > 0 && work.every((work) => work.statusCode === 'CANCELLED')))
          );
        })
        .map((plan) => ({
          ...toProductionPlanFact(plan),
          orderNo: displayErpOrderNo(order),
          itemId: order.itemId,
          itemCode: item.item.itemCode,
          itemName: item.item.itemName,
        }));
    }),
  );
  return groups.flat();
};

export const useWeeklyPlanContext = (
  plantId: number | null,
  from: string,
  to: string,
  enabled: boolean,
  excludedOrders: readonly number[],
) => {
  const { client } = useApiClient();
  const excluded = [...excludedOrders].sort((a, b) => a - b);
  return useQuery({
    queryKey: ['production-plans', 'weekly-context', plantId, from, to, excluded],
    enabled: enabled && plantId !== null,
    queryFn: () => fetchOtherOrderPlans(client, plantId!, from, to, excluded),
  });
};
