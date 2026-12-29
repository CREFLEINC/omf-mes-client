import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient, LineShiftOccupied } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { useApiClient } from '../../../patterns/api-context';
import { fetchOtherOrderPlans, type WeeklyContextPlan } from './weekly-plan-context';

const t = messages.erpWoPlanning.slots;

export const WHOLE_DAY = '';

export const lineDayKey = (planDate: string, lineId: string | number): string =>
  `${planDate}|${String(lineId)}`;

export interface LinePlan {
  date: string;
  lineId: string;
  shiftId: string;
  by: string;
  itemId: number | undefined;
  itemCode: string | undefined;
  itemName?: string;
  quantity: number;
  uomId?: number;
  planId: number | null;
  sequenceNo: number | null;
  setupMinutes: number | null;
  productionSeconds: number | null;
}

export interface LineOrderFacts {
  planId: number | null;
  sequenceNo: number | null;
}

const orderRank = ({ planId, sequenceNo }: LineOrderFacts) =>
  planId === null ? 2 : sequenceNo === null ? 0 : 1;

export const inLineOrder = (a: LineOrderFacts, b: LineOrderFacts): number =>
  orderRank(a) - orderRank(b) ||
  (a.sequenceNo ?? 0) - (b.sequenceNo ?? 0) ||
  (a.planId ?? 0) - (b.planId ?? 0);

export const sameSlot = (
  a: { date: string; shiftId: string },
  b: { date: string; shiftId: string },
): boolean =>
  a.date === b.date &&
  (a.shiftId === b.shiftId || a.shiftId === WHOLE_DAY || b.shiftId === WHOLE_DAY);

export const lineShiftOccupiedMessage = (
  occupied: LineShiftOccupied,
  otherPlan?: string,
): string => {
  const by = occupied.erpOrderNo ?? occupied.productionOrderNo ?? occupied.planNo;
  const where = [occupied.planDate, t.sameLineShift].filter(Boolean).join(' ');
  const head =
    by !== undefined
      ? t.occupiedBy(where, by)
      : otherPlan !== undefined
        ? t.otherPlanPicked(otherPlan, where)
        : t.occupiedOther(where);
  return t.changeHint(head);
};

export const linePlanOf = (plan: WeeklyContextPlan): LinePlan => ({
  date: plan.planDate,
  lineId: plan.plannedLineId === null ? '' : String(plan.plannedLineId),
  shiftId: plan.plannedShiftId === null ? WHOLE_DAY : String(plan.plannedShiftId),
  by: plan.orderNo,
  itemId: plan.itemId,
  itemCode: plan.itemCode,
  itemName: plan.itemName,
  quantity: plan.plannedQty,
  uomId: plan.uomId,
  planId: plan.productionPlanId,
  sequenceNo: plan.lineSequenceNo ?? null,
  setupMinutes: plan.setupMinutes ?? null,
  productionSeconds: plan.expectedDurationSec ?? null,
});

const fetchLinePlans = async (
  client: ApiClient['client'],
  queryClient: QueryClient,
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
): Promise<LinePlan[]> => {
  const groups: LinePlan[][] = [];
  for (const plantId of plantIds) {
    const plans = await fetchOtherOrderPlans(
      client,
      queryClient,
      plantId,
      from,
      to,
      excludedOrderIds,
    );
    groups.push(plans.map(linePlanOf));
  }
  return groups
    .flat()
    .filter((plan) => plan.lineId !== '')
    .sort(inLineOrder);
};

export const useLinePlans = (
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
  enabled = true,
) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const plants = [...new Set(plantIds)].sort((a, b) => a - b);
  return useQuery({
    queryKey: [
      'production-plans',
      'line-plans',
      plants,
      from,
      to,
      [...excludedOrderIds].sort((a, b) => a - b),
    ],
    enabled: enabled && plants.length > 0 && from !== '' && to !== '' && from <= to,
    queryFn: () => fetchLinePlans(client, queryClient, plants, from, to, excludedOrderIds),
  });
};
