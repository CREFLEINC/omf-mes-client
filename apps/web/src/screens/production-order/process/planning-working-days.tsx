import { useQuery } from '@tanstack/react-query';
import type { ApiClient, PlanningComponents } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { shiftPlanDate } from './plan-view-model';

const t = messages.erpWoPlanning.workingDays;

export type PlanningDay = PlanningComponents['schemas']['PlanningCalendarDay'];
export interface PlanningDayTarget {
  plantId: number;
  productionLineId?: number | null;
  from: string;
  to: string;
  capacity?: { cycleTimeSec: number; decimalScale: number };
}
export const planningDayKey = (
  plantId: number,
  lineId: number | null | undefined,
  date: string,
  capacity?: PlanningDayTarget['capacity'],
) =>
  `${plantId}:${lineId ?? ''}:${date}${capacity ? `:${capacity.cycleTimeSec}:${capacity.decimalScale}` : ''}`;
export const resolvePlanningDays = async (
  client: ApiClient['client'],
  targets: readonly PlanningDayTarget[],
) => {
  const ranges: PlanningDayTarget[] = [];
  for (const target of targets) {
    if (
      shiftPlanDate(target.from, 0) !== target.from ||
      shiftPlanDate(target.to, 0) !== target.to ||
      target.from > target.to
    )
      throw new Error(t.rangeInvalid);
    for (let from = target.from; from <= target.to; from = shiftPlanDate(from, 92))
      ranges.push({ ...target, from, to: [shiftPlanDate(from, 91), target.to].sort()[0]! });
  }
  const unique = [...new Map(ranges.map((t) => [JSON.stringify(t), t])).values()];
  const result = new Map<string, PlanningDay>();
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const data = await runRequest(() =>
      client.POST('/planning/working-days:resolve', { body: { targets: batch } }),
    );
    for (const [index, target] of batch.entries()) {
      const item = data.items[index];
      if (
        !item ||
        item.plantId !== target.plantId ||
        item.productionLineId !== (target.productionLineId ?? null) ||
        item.from !== target.from ||
        item.to !== target.to
      )
        throw new Error(t.resultIncomplete);
      const byDate = new Map(item.days.map((day) => [day.date, day]));
      for (let date = target.from; date <= target.to; date = shiftPlanDate(date, 1)) {
        const day = byDate.get(date);
        if (!day) throw new Error(t.resultMissingDate);
        result.set(
          planningDayKey(target.plantId, target.productionLineId, date, target.capacity),
          day,
        );
      }
    }
  }
  return result;
};
export const usePlanningDays = (targets: readonly PlanningDayTarget[]) => {
  const { client } = useApiClient();
  const unique = [
    ...new Map(
      targets
        .filter(
          (t) =>
            t.from &&
            t.to &&
            shiftPlanDate(t.from, 0) === t.from &&
            shiftPlanDate(t.to, 0) === t.to,
        )
        .map((t) => [JSON.stringify(t), t]),
    ).values(),
  ];
  return useQuery({
    queryKey: ['planning-working-days', unique],
    enabled: unique.length > 0,
    queryFn: () => resolvePlanningDays(client, unique),
    retry: false,
    staleTime: 0,
  });
};
export const planningDayMessage = (day?: PlanningDay): string | null => {
  if (!day) return null;
  if (day.statusCode === 'HOLIDAY') {
    const names: Readonly<Record<string, string>> = t.reasons;
    const reason =
      day.remarks ||
      (day.reasonCode
        ? (names[day.reasonCode] ?? day.reasonCode)
        : day.sourceCode === 'WEEKLY_POLICY'
          ? t.weeklyOff
          : '');
    return t.holiday(reason);
  }
  if (day.statusCode === 'UNDETERMINED') return t.undetermined;
  if (day.statusCode === 'PARTIAL')
    return t.partial(
      day.startTime && day.endTime
        ? `${day.startTime.slice(0, 5)} ~ ${day.endTime.slice(0, 5)}`
        : '',
    );
  return null;
};
export const PlanningDayNotice = ({ day }: { day?: PlanningDay }) => {
  const message = planningDayMessage(day);
  return message ? (
    <p
      className={`erp-wo-planning-day-notice ${day?.statusCode === 'HOLIDAY' ? 'is-holiday' : ''}`}
      role="status"
    >
      {message}
    </p>
  ) : null;
};

export const planningHolidayLabel = (day: PlanningDay): string => {
  const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
  const weekend = weekday === 0 || weekday === 6;
  return day.sourceCode === 'WEEKLY_POLICY'
    ? t.weekend
    : weekend
      ? t.weekendHoliday
      : messages.erpWoPlanning.common.holiday;
};
