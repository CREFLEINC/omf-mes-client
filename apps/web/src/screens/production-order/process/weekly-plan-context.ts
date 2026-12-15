import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { toProductionPlanFact } from '../../production-plan/queries';
import type { ProductionPlanFact } from '../../production-plan/types';
import { displayErpOrderNo } from '../types';
export interface WeeklyContextPlan extends ProductionPlanFact {
  orderNo: string;
  itemId: number;
  itemCode: string;
  itemName: string;
}
const plantPlansKey = (plantId: number, from: string, to: string) =>
  ['production-plans', 'other-order-plans', plantId, from, to] as const;
const orderContextKey = (productionOrderId: number) =>
  ['production-plans', 'order-context', productionOrderId] as const;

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
  if (workOrders.truncated) throw new Error(messages.erpWoPlanning.context.workOrdersTruncated);
  return { order, item, workOrders: workOrders.items };
};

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
        params: { query: { plantId, planDateFrom: from, planDateTo: to, page, size } },
      }),
    ),
  );
  if (plans.truncated) throw new Error(messages.erpWoPlanning.context.plansTruncated);
  const candidates = plans.items.filter((plan) => plan.planDate >= from && plan.planDate <= to);
  const served = candidates.flatMap((plan) => {
    const { productionOrderStatusCode, itemId, itemCode, itemName, allWorkOrdersCancelled } = plan;
    if (
      productionOrderStatusCode === undefined ||
      itemId === undefined ||
      itemCode === undefined ||
      itemName === undefined ||
      allWorkOrdersCancelled === undefined
    ) {
      return [];
    }
    return [
      { plan, productionOrderStatusCode, itemId, itemCode, itemName, allWorkOrdersCancelled },
    ];
  });
  const servedIds = new Set(served.map(({ plan }) => plan.productionPlanId));
  const fromServed: WeeklyContextPlan[] = served
    .filter(
      ({ plan, productionOrderStatusCode, allWorkOrdersCancelled }) =>
        productionOrderStatusCode !== 'CANCELLED' &&
        plan.statusCode !== 'CANCELLED' &&
        (plan.statusCode === 'DRAFT' || !allWorkOrdersCancelled),
    )
    .map(({ plan, itemId, itemCode, itemName }) => ({
      ...toProductionPlanFact(plan),
      orderNo: displayErpOrderNo(plan),
      itemId,
      itemCode,
      itemName,
    }));
  const unserved = candidates.filter((plan) => !servedIds.has(plan.productionPlanId));
  const groups = await Promise.all(
    [...new Set(unserved.map((plan) => plan.productionOrderId))].map(async (id) => {
      const { order, item, workOrders } = await queryClient.fetchQuery({
        queryKey: orderContextKey(id),
        queryFn: () => fetchOrderContext(client, id),
      });
      if (order.plantId !== plantId || item === null) return [];
      return unserved
        .filter((plan) => plan.productionOrderId === id)
        .filter((plan) => {
          const work = workOrders.filter((work) => work.productionPlanId === plan.productionPlanId);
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
  return [...fromServed, ...groups.flat()];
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
