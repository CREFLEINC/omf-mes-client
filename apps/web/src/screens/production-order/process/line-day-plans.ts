import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient, LineShiftOccupied } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { useApiClient } from '../../../patterns/api-context';
import { fetchOtherOrderPlans } from './weekly-plan-context';

const t = messages.erpWoPlanning.slots;

export const WHOLE_DAY = '';

export const lineDayKey = (planDate: string, lineId: string | number): string =>
  `${planDate}|${String(lineId)}`;

export type TakenLineShifts = ReadonlyMap<string, ReadonlyMap<string, string>>;

export interface LineShiftPlan {
  planDate: string;
  plannedLineId: string;
  plannedShiftId: string;
  by: string;
}

export const takeLineShift = (
  taken: Map<string, Map<string, string>>,
  { planDate, plannedLineId, plannedShiftId, by }: LineShiftPlan,
): void => {
  if (!planDate || !plannedLineId) return;
  const key = lineDayKey(planDate, plannedLineId);
  const day = taken.get(key) ?? new Map<string, string>();
  if (!day.has(plannedShiftId)) day.set(plannedShiftId, by);
  taken.set(key, day);
};

export const takenLineShifts = (
  plans: readonly LineShiftPlan[],
  base: TakenLineShifts = new Map(),
): Map<string, Map<string, string>> => {
  const taken = new Map([...base].map(([key, day]) => [key, new Map(day)]));
  for (const plan of plans) takeLineShift(taken, plan);
  return taken;
};

export const lineShiftTakenBy = (
  taken: TakenLineShifts,
  planDate: string,
  lineId: string,
  shiftId: string,
): string | undefined => {
  if (!planDate || !lineId) return undefined;
  const day = taken.get(lineDayKey(planDate, lineId));
  if (day === undefined) return undefined;
  if (shiftId === WHOLE_DAY) return day.values().next().value;
  return day.get(shiftId) ?? day.get(WHOLE_DAY);
};

export interface SlotHolder {
  by: string;
  plan?: string;
}

export const slotHolderText = (holder: SlotHolder | string): string =>
  typeof holder === 'string'
    ? t.holderPlan(holder)
    : holder.plan !== undefined
      ? t.sameOrderOtherPlan(holder.plan)
      : t.holderPlan(holder.by);

export const lineShiftTakenMessage = (
  planDate: string,
  lineName: string,
  shiftName: string,
  holder: SlotHolder | string,
): string =>
  t.takenAt([planDate, lineName, shiftName].filter(Boolean).join(' '), slotHolderText(holder));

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

export interface TakenLineSlots {
  taken: Map<string, Map<string, string>>;
  items: Map<string, Map<string, number>>;
  codes: Map<string, Map<string, string>>;
  quantities: Map<string, Map<string, number>>;
}

const fetchTakenLineSlots = async (
  client: ApiClient['client'],
  queryClient: QueryClient,
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
): Promise<TakenLineSlots> => {
  const taken = new Map<string, Map<string, string>>();
  const items = new Map<string, Map<string, number>>();
  const codes = new Map<string, Map<string, string>>();
  const quantities = new Map<string, Map<string, number>>();
  for (const plantId of new Set(plantIds)) {
    const plans = await fetchOtherOrderPlans(
      client,
      queryClient,
      plantId,
      from,
      to,
      excludedOrderIds,
    );
    for (const plan of plans) {
      const slot = {
        planDate: plan.planDate,
        plannedLineId: plan.plannedLineId === null ? '' : String(plan.plannedLineId),
        plannedShiftId: plan.plannedShiftId === null ? WHOLE_DAY : String(plan.plannedShiftId),
      };
      takeLineShift(taken, { ...slot, by: plan.orderNo });
      if (!slot.plannedLineId) continue;
      const key = lineDayKey(slot.planDate, slot.plannedLineId);
      const day = items.get(key) ?? new Map<string, number>();
      if (!day.has(slot.plannedShiftId)) day.set(slot.plannedShiftId, plan.itemId);
      items.set(key, day);
      const codeDay = codes.get(key) ?? new Map<string, string>();
      if (!codeDay.has(slot.plannedShiftId)) codeDay.set(slot.plannedShiftId, plan.itemCode);
      codes.set(key, codeDay);
      const qtyDay = quantities.get(key) ?? new Map<string, number>();
      qtyDay.set(slot.plannedShiftId, (qtyDay.get(slot.plannedShiftId) ?? 0) + plan.plannedQty);
      quantities.set(key, qtyDay);
    }
  }
  return { taken, items, codes, quantities };
};

export const fetchTakenLineShifts = async (
  client: ApiClient['client'],
  queryClient: QueryClient,
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
): Promise<Map<string, Map<string, string>>> =>
  (await fetchTakenLineSlots(client, queryClient, plantIds, from, to, excludedOrderIds)).taken;

const takenQueryKey = (
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
) => [
  'production-plans',
  'line-shifts',
  [...new Set(plantIds)].sort((a, b) => a - b),
  from,
  to,
  [...excludedOrderIds].sort((a, b) => a - b),
];

export const useTakenLineSlots = (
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
    queryKey: takenQueryKey(plantIds, from, to, excludedOrderIds),
    enabled: enabled && plants.length > 0 && from !== '' && to !== '' && from <= to,
    queryFn: () => fetchTakenLineSlots(client, queryClient, plants, from, to, excludedOrderIds),
  });
};

export const useTakenLineShifts = (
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
    queryKey: takenQueryKey(plantIds, from, to, excludedOrderIds),
    enabled: enabled && plants.length > 0 && from !== '' && to !== '' && from <= to,
    queryFn: () => fetchTakenLineSlots(client, queryClient, plants, from, to, excludedOrderIds),
    select: (data) => data.taken,
  });
};

export interface SlotRow extends LineShiftPlan {
  key: string;
  editable: boolean;
  label?: string;
}

export const slotConflicts = (
  rows: readonly SlotRow[],
  others: TakenLineShifts,
): Map<string, SlotHolder> => {
  const conflicts = new Map<string, SlotHolder>();
  for (const row of rows) {
    if (!row.editable) continue;
    const by = lineShiftTakenBy(others, row.planDate, row.plannedLineId, row.plannedShiftId);
    if (by !== undefined) {
      conflicts.set(row.key, { by });
      continue;
    }
    const peer = rows.find(
      (candidate) =>
        candidate.key !== row.key &&
        lineShiftTakenBy(
          takenLineShifts([candidate]),
          row.planDate,
          row.plannedLineId,
          row.plannedShiftId,
        ) !== undefined,
    );
    if (peer === undefined) continue;
    conflicts.set(
      row.key,
      peer.by === row.by && peer.label !== undefined
        ? { by: peer.by, plan: peer.label }
        : { by: peer.by },
    );
  }
  return conflicts;
};

const NO_TAKEN: TakenLineShifts = new Map();

export const usePlanSlotConflicts = (
  rows: readonly SlotRow[],
  plantIds: readonly number[],
  orderIds: readonly number[],
) => {
  const dates = rows
    .filter((row) => row.editable && row.planDate && row.plannedLineId)
    .map((row) => row.planDate)
    .sort();
  const others = useTakenLineShifts(
    plantIds,
    dates[0] ?? '',
    dates.at(-1) ?? '',
    orderIds,
    dates.length > 0,
  );
  return {
    conflicts: slotConflicts(rows, others.data ?? NO_TAKEN),
    checking: dates.length > 0 && others.isLoading,
    failed: dates.length > 0 && others.isError,
  };
};
