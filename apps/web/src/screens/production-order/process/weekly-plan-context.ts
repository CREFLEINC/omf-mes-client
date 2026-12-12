import { displayErpOrderNo } from '../types';
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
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
/*
 * 캐시 키(성능 점검 중-2) — 주간 편성 「전체 편성 보기」와 칸 점유(자동 분배 · 빈 칸 회색 칩)가 같은 기간을 따로 받았고, 오더마다
 * 상세 · 품목 · W/O 목록 3번을 주를 넘길 때마다 다시 불렀다. 공장 · 기간 하나에 한 번 받아 편집 중인 오더는 쓰는 쪽이 빼고,
 * 오더 한 건의 세 조회는 오더 키로 캐시해 이웃 주가 나눠 쓴다. 모두 `production-plans` 아래라 계획 쓰기 뒤 같이 무효화된다.
 */
const plantPlansKey = (plantId: number, from: string, to: string) =>
  ['production-plans', 'other-order-plans', plantId, from, to] as const;
const orderContextKey = (productionOrderId: number) =>
  ['production-plans', 'order-context', productionOrderId] as const;

/** 오더 한 건의 상세 · 품목 · W/O 목록. 취소 오더는 품목 · W/O 를 부르지 않는다. */
const fetchOrderContext = async (client: ApiClient['client'], id: number) => {
  const order = await runRequest(() =>
    client.GET('/planning/production-orders/{productionOrderId}', {
      params: { path: { productionOrderId: id } },
    }),
  );
  if (order.statusCode === 'CANCELLED') return { order, item: null, workOrders: [] };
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
  return { order, item, workOrders: workOrders.items };
};

/**
 * 한 공장의 다른 ERP W/O 계획(기간 안 · 취소 빼고). 주간 편성의 「전체 편성 보기」와 분배의 라인 · 날짜 겹침 검사가 함께 쓴다.
 * `excluded` 는 화면이 편집 중인 ERP W/O 다 — 그 계획은 화면의 편집 행으로 본다.
 */
export const fetchOtherOrderPlans = async (
  client: ApiClient['client'],
  queryClient: QueryClient,
  plantId: number,
  from: string,
  to: string,
  excluded: readonly number[],
): Promise<WeeklyContextPlan[]> => {
  const plans = await queryClient.fetchQuery({
    queryKey: plantPlansKey(plantId, from, to),
    queryFn: () => fetchPlantOrderPlans(client, queryClient, plantId, from, to),
  });
  return excluded.length === 0
    ? plans
    : plans.filter((plan) => !excluded.includes(plan.productionOrderId));
};

const fetchPlantOrderPlans = async (
  client: ApiClient['client'],
  queryClient: QueryClient,
  plantId: number,
  from: string,
  to: string,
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
  const candidates = plans.items.filter((plan) => plan.planDate >= from && plan.planDate <= to);
  const groups = await Promise.all(
    [...new Set(candidates.map((plan) => plan.productionOrderId))].map(async (id) => {
      const { order, item, workOrders } = await queryClient.fetchQuery({
        queryKey: orderContextKey(id),
        queryFn: () => fetchOrderContext(client, id),
      });
      if (order.plantId !== plantId || item === null) return [];
      return candidates
        .filter((plan) => plan.productionOrderId === id)
        .filter((plan) => {
          const work = workOrders.filter((work) => work.productionPlanId === plan.productionPlanId);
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
  const queryClient = useQueryClient();
  const excluded = [...excludedOrders].sort((a, b) => a - b);
  return useQuery({
    queryKey: ['production-plans', 'weekly-context', plantId, from, to, excluded],
    enabled: enabled && plantId !== null,
    queryFn: () => fetchOtherOrderPlans(client, queryClient, plantId!, from, to, excluded),
  });
};
