import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { shiftPlanDate } from './plan-view-model';
import {
  DEFAULT_CHANGEOVER_SECONDS,
  type CalendarDay,
  type LineChangeover,
  type LineContext,
} from './segmented-distribution-model';

export interface DistributionCalendarTarget {
  key: string;
  plantId: number;
  productionLineId: number;
  from: string;
  to: string;
  capacity?: { cycleTimeSec: number; decimalScale: number };
  itemIds?: readonly number[];
  withDayBefore?: boolean;
}

export interface DistributionCalendarResult {
  days: CalendarDay[];
  line: LineContext | undefined;
}

const MAX_DAYS = 92;
const MAX_TARGETS = 50;

export const resolveDistributionCalendar = async (
  client: ApiClient['client'],
  targets: readonly DistributionCalendarTarget[],
): Promise<Map<string, DistributionCalendarResult>> => {
  const pieces = targets.flatMap((target) => {
    const chunks: {
      target: DistributionCalendarTarget;
      from: string;
      to: string;
      first: boolean;
      dayBefore: boolean;
    }[] = [];
    if (target.withDayBefore) {
      const eve = shiftPlanDate(target.from, -1);
      chunks.push({ target, from: eve, to: eve, first: false, dayBefore: true });
    }
    for (let from = target.from; from <= target.to; from = shiftPlanDate(from, MAX_DAYS))
      chunks.push({
        target,
        from,
        to: [shiftPlanDate(from, MAX_DAYS - 1), target.to].sort()[0]!,
        first: from === target.from,
        dayBefore: false,
      });
    return chunks;
  });
  const result = new Map<string, DistributionCalendarResult>();
  for (let index = 0; index < pieces.length; index += MAX_TARGETS) {
    const batch = pieces.slice(index, index + MAX_TARGETS);
    const data = await runRequest(() =>
      client.POST('/planning/working-days:resolve', {
        body: {
          targets: batch.map(({ target, from, to, first, dayBefore }) => ({
            plantId: target.plantId,
            productionLineId: target.productionLineId,
            from,
            to,
            ...(target.capacity && !dayBefore ? { capacity: target.capacity } : {}),
            ...(first && target.capacity && target.itemIds?.length
              ? { itemIds: [...target.itemIds] }
              : {}),
          })),
        },
      }),
    );
    for (const [position, piece] of batch.entries()) {
      const item = data.items[position];
      if (!item || item.from !== piece.from || item.to !== piece.to)
        throw new Error(messages.erpWoDistribution.calendar.loadFailed);
      const entry = result.get(piece.target.key) ?? { days: [], line: undefined };
      entry.days.push(...item.days);
      if (piece.first && piece.target.capacity) {
        const changeovers = new Map<number, LineChangeover>();
        for (const changeover of item.changeovers ?? [])
          changeovers.set(changeover.itemId, {
            moldId: changeover.moldId,
            cavityCount: changeover.cavityCount ?? null,
            activeCavityCount: changeover.activeCavityCount ?? null,
            moldChangeSeconds: changeover.moldChangeSeconds ?? DEFAULT_CHANGEOVER_SECONDS,
            purgeSeconds: changeover.purgeSeconds ?? DEFAULT_CHANGEOVER_SECONDS,
          });
        const last = item.lastPlanBefore;
        entry.line = {
          changeovers,
          lastPlanBefore:
            last === undefined || last === null
              ? null
              : {
                  planDate: last.planDate,
                  shiftId: last.shiftId === null ? '' : String(last.shiftId),
                  itemId: last.itemId,
                  moldId: last.moldId,
                },
        };
      }
      result.set(piece.target.key, entry);
    }
  }
  return result;
};

export const useDistributionCalendar = (targets: readonly DistributionCalendarTarget[]) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['planning-working-days', 'distribution', targets],
    enabled: targets.length > 0,
    queryFn: () => resolveDistributionCalendar(client, targets),
    retry: false,
    staleTime: 0,
  });
};
