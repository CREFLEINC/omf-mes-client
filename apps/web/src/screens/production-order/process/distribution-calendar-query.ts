/**
 * 자동 분배 교대 달력의 근무일 조회 — 조건(라인 · 기간)마다 교대별 가동 시간(휴식 뺀 값 · 서버 #1217), 그 라인에서 품목들의
 * 기본 금형과 생산 전환 시간(#1218 · #1222), 기간 직전 마지막 계획(#1218)을 한 번에 받는다.
 * 서버는 한 묶음에 92일까지만 받으므로 긴 기간은 나눠 묻는다 — 전환 정보는 첫 조각, 직전 계획도 첫 조각의 것이다.
 */
import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@omf-mes/api-client';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { shiftPlanDate } from './plan-view-model';
import type { CalendarDay, LineChangeover, LineContext } from './segmented-distribution-model';

export interface DistributionCalendarTarget {
  /** 조건 id — 결과를 찾는 열쇠. */
  key: string;
  plantId: number;
  productionLineId: number;
  from: string;
  to: string;
  /** 표준 C/T 를 알면 보낸다 — 교대별 가동 시간과 전환 정보는 이것을 보낸 묶음만 온다. */
  capacity?: { cycleTimeSec: number; decimalScale: number };
  /** 전환 정보를 물을 품목 — 맨 앞이 분배할 품목, 뒤는 기간 안 다른 계획의 품목(20개까지). */
  itemIds?: readonly number[];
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
    }[] = [];
    for (let from = target.from; from <= target.to; from = shiftPlanDate(from, MAX_DAYS))
      chunks.push({
        target,
        from,
        to: [shiftPlanDate(from, MAX_DAYS - 1), target.to].sort()[0]!,
        first: from === target.from,
      });
    return chunks;
  });
  const result = new Map<string, DistributionCalendarResult>();
  for (let index = 0; index < pieces.length; index += MAX_TARGETS) {
    const batch = pieces.slice(index, index + MAX_TARGETS);
    const data = await runRequest(() =>
      client.POST('/planning/working-days:resolve', {
        body: {
          targets: batch.map(({ target, from, to, first }) => ({
            plantId: target.plantId,
            productionLineId: target.productionLineId,
            from,
            to,
            ...(target.capacity ? { capacity: target.capacity } : {}),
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
        throw new Error('가동 시간 조회 결과를 모두 받지 못했습니다. 다시 열어 주세요.');
      const entry = result.get(piece.target.key) ?? { days: [], line: undefined };
      entry.days.push(...item.days);
      if (piece.first && piece.target.capacity) {
        const changeovers = new Map<number, LineChangeover>();
        for (const changeover of item.changeovers ?? [])
          changeovers.set(changeover.itemId, {
            moldId: changeover.moldId,
            cavityCount: changeover.cavityCount ?? null,
            activeCavityCount: changeover.activeCavityCount ?? null,
            moldChangeSeconds: changeover.moldChangeSeconds,
            purgeSeconds: changeover.purgeSeconds,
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
