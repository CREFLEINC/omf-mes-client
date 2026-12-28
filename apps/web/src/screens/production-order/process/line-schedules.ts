import {
  createIdempotencyKey,
  type ApiClient,
  type LineSchedulePlan,
  type LineScheduleResponse,
} from '@omf-mes/api-client';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { toPlantDateTimeParts } from '../../../patterns/plant-time';
import { runRequest } from '../../../patterns/request';
import { shiftPlanDate } from './plan-view-model';
import { expectedEndKey, type ExpectedEnds } from './segmented-distribution-model';

const MAX_DAYS = 31;

export interface LineSchedules {
  plans: ReadonlyMap<number, LineSchedulePlan>;
  lines: ReadonlyMap<string, readonly LineSchedulePlan[]>;
}

const mergeSchedules = (responses: readonly LineScheduleResponse[]): LineSchedules => {
  const plans = new Map<number, LineSchedulePlan>();
  const lines = new Map<string, LineSchedulePlan[]>();
  for (const line of responses.flatMap((response) => response.items)) {
    const lineId = String(line.productionLineId);
    lines.set(lineId, [...(lines.get(lineId) ?? []), ...line.plans]);
    for (const plan of line.plans) plans.set(plan.productionPlanId, plan);
  }
  return { plans, lines };
};

export const useLineSchedules = (
  plantIds: readonly number[],
  from: string,
  to: string,
  enabled = true,
) => {
  const { client } = useApiClient();
  const ready = enabled && from !== '' && to !== '' && from <= to;
  const lastDay = ready ? [to, shiftPlanDate(from, MAX_DAYS - 1)].sort()[0]! : to;
  return useQueries({
    queries: [...new Set(plantIds)]
      .sort((a, b) => a - b)
      .map((plantId) => ({
        queryKey: ['production-plans', 'line-schedules', plantId, from, lastDay],
        enabled: ready,
        retry: false,
        queryFn: () =>
          runRequest(() =>
            client.GET('/planning/line-schedules', {
              params: { query: { plantId, planDateFrom: from, planDateTo: lastDay } },
            }),
          ),
      })),
    combine: (results) => ({
      data: mergeSchedules(results.flatMap((result) => (result.data ? [result.data] : []))),
      isPending: ready && results.some((result) => result.isPending),
      isError: results.some((result) => result.isError),
      refetch: () => results.forEach((result) => void result.refetch()),
    }),
  });
};

export const plantSeconds = (value: string | null): number | null => {
  const parts = toPlantDateTimeParts(value);
  return parts === null ? null : Date.parse(`${parts.date}T${parts.time}:00Z`) / 1000;
};

export const expectedEndsOf = (schedules: LineSchedules): ExpectedEnds => {
  const byPlan = new Map<number, number>();
  const bySlot = new Map<string, number>();
  for (const [lineId, plans] of schedules.lines)
    for (const plan of plans) {
      const end = plantSeconds(plan.expectedEndAt);
      if (end === null) continue;
      byPlan.set(plan.productionPlanId, end);
      const key = expectedEndKey(plan.planDate, lineId, String(plan.plannedShiftId));
      bySlot.set(key, Math.max(bySlot.get(key) ?? 0, end));
    }
  return { byPlan, bySlot };
};

export const movedOrder = (ids: readonly number[], id: number, step: -1 | 1): number[] => {
  const from = ids.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
};

export const reorderPlans = (
  client: ApiClient['client'],
  slot: { lineId: string; date: string; shiftId: string },
  productionPlanIds: number[],
) =>
  runRequest(() =>
    client.POST('/planning/production-plans:reorder', {
      params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
      body: {
        plannedLineId: Number(slot.lineId),
        planDate: slot.date,
        plannedShiftId: Number(slot.shiftId),
        productionPlanIds,
      },
    }),
  );
