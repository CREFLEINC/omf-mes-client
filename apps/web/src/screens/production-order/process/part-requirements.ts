import type {
  PartRequirement,
  PartRequirementPlan,
  PartRequirementResponse,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { durationText } from './distribution-summary';
import { plantSeconds } from './line-schedules';

const t = messages.erpWoPlanning.parts;

export type PartTone = 'ready' | 'late' | 'over' | 'unknown' | 'first';

export interface PartChip {
  tone: PartTone;
  text: string;
}

export const usePartRequirements = (
  plantId: number | null,
  lineId: string,
  date: string,
  enabled: boolean,
) => {
  const { client } = useApiClient();
  return useQuery<PartRequirementResponse>({
    queryKey: ['production-plans', 'part-requirements', plantId, lineId, date],
    enabled: enabled && plantId !== null,
    retry: false,
    queryFn: () =>
      runRequest(() =>
        client.GET('/planning/part-requirements', {
          params: {
            query: {
              plantId: plantId ?? 0,
              plannedLineId: Number(lineId),
              planDateFrom: date,
              planDateTo: date,
            },
          },
        }),
      ),
  });
};

export const suppliedQty = (part: PartRequirement): number =>
  part.supplies.reduce((sum, supply) => sum + supply.qty, 0);

const lateSeconds = (plan: PartRequirementPlan, part: PartRequirement): number => {
  const planned = plantSeconds(plan.earliestStartAt);
  const ready = plantSeconds(part.earliestStartAt);
  if (planned === null || ready === null) return 0;
  return Math.max(0, ready - (planned - plan.waitMinutes * 60));
};

export const partChipOf = (plan: PartRequirementPlan, part: PartRequirement): PartChip => {
  if (part.unknownReasonCode !== null)
    return { tone: 'unknown', text: t.unknown[part.unknownReasonCode] };
  if (part.shortageQty > 0) return { tone: 'over', text: t.short };
  const late = lateSeconds(plan, part);
  return late >= 60
    ? { tone: 'late', text: t.late(durationText(late)) }
    : { tone: 'ready', text: t.ready };
};

export const needsAttention = (plan: PartRequirementPlan, part: PartRequirement): boolean =>
  part.shortageQty > 0 || partChipOf(plan, part).tone === 'late';

const planChipOf = (plan: PartRequirementPlan): PartChip => {
  if (plan.parts.some((part) => part.shortageQty > 0)) return { tone: 'over', text: t.short };
  if (plan.statusCode === 'LATE')
    return { tone: 'late', text: t.late(durationText(plan.waitMinutes * 60)) };
  if (plan.statusCode === 'READY') return { tone: 'ready', text: t.ready };
  const reason = plan.parts.find((part) => part.unknownReasonCode !== null)?.unknownReasonCode;
  return { tone: 'unknown', text: t.unknown[reason ?? 'SCHEDULE_UNKNOWN'] };
};

export const planChipsOf = (
  planId: number | null,
  plans: readonly PartRequirementPlan[],
): PartChip[] => {
  const own = plans.find((plan) => plan.productionPlanId === planId);
  const canGoFirst =
    planId !== null &&
    plans.some(
      (plan) =>
        (plan.statusCode === 'LATE' || plan.statusCode === 'SHORT') &&
        plan.swapPlanIds.includes(planId),
    );
  return [
    ...(own === undefined ? [] : [planChipOf(own)]),
    ...(canGoFirst ? [{ tone: 'first' as const, text: t.canGoFirst }] : []),
  ];
};
