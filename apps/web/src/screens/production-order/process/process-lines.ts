import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { PLANT_UTC_OFFSET, plantToday } from '../../../patterns/plant-time';
import { runRequest } from '../../../patterns/request';
import { shiftPlanMonth } from './board-period';
import type { PlanLine } from './plan-step';

const t = messages.erpWorkOrderFlow.process.plan.workspace;

export interface LineHistory {
  itemId: number;
  productionLineId?: number | null;
  statusCode: string;
}

/** own: 이 공정의 설비가 놓인 라인 · other: 다른 공정의 설비만 놓인 라인 */
export interface ProcessLineIds {
  own: ReadonlySet<number>;
  other: ReadonlySet<number>;
}

/**
 * 이번 달(1일 ~ 말일) 같은 품목의 W/O 가 있는 라인을 W/O 가 많은 순으로 추천하고 나머지를 뒤에 둔다 —
 * 라인의 공정은 고정이 아니라서 어떤 라인도 빼지 않는다(omf-all-around#529).
 */
export const orderLines = (
  lines: readonly PlanLine[],
  itemId: number,
  history: readonly LineHistory[] = [],
  processLines: ProcessLineIds = { own: new Set(), other: new Set() },
): PlanLine[] => {
  const useCount = new Map<number, number>();
  for (const work of history) {
    if (work.itemId !== itemId || work.statusCode === 'CANCELLED') continue;
    if (work.productionLineId == null) continue;
    useCount.set(work.productionLineId, (useCount.get(work.productionLineId) ?? 0) + 1);
  }
  // 이력이 최신순이라 건수가 같으면 최근에 쓴 라인이 앞이다
  const used = [...useCount].sort(([, a], [, b]) => b - a).map(([id]) => id);
  const recommended = used.flatMap((id) => {
    const line = lines.find((entry) => entry.id === id);
    return line === undefined ? [] : [{ ...line, recommended: true }];
  });
  const rankOf = (line: PlanLine) =>
    processLines.own.has(line.id) ? 0 : processLines.other.has(line.id) ? 2 : 1;
  return [
    ...recommended,
    ...lines.filter((line) => !used.includes(line.id)).sort((a, b) => rankOf(a) - rankOf(b)),
  ];
};

/** W/O 의 품목·공정에 맞춰 순서를 정한 라인. 이력을 못 받아도 라인은 모두 보인다. */
export const useOrderedLines = (
  plantId: number | null,
  { itemId, itemCode }: { itemId: number; itemCode: string | undefined },
  processIds: readonly number[],
  lines: readonly PlanLine[],
) => {
  const { client } = useApiClient();
  const ids = [...new Set(processIds)].sort((left, right) => left - right);
  const today = plantToday();
  const monthStart = (months: number) =>
    `${shiftPlanMonth(today, months)}T00:00:00${PLANT_UTC_OFFSET}`;
  const plannedStartFrom = monthStart(0);
  const plannedStartTo = monthStart(1);

  const equipments = useQuery({
    queryKey: ['production-order-process-lines', plantId, ids.join(',')],
    enabled: plantId !== null && ids.length > 0,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<ProcessLineIds> => {
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { plantId: plantId ?? 0, page, size } },
            signal,
          }),
        ),
      );
      const own = new Set<number>();
      const other = new Set<number>();
      for (const { processId, productionLineId } of items) {
        if (processId == null || productionLineId == null) continue;
        (ids.includes(processId) ? own : other).add(productionLineId);
      }
      return { own, other };
    },
  });
  const history = useQuery({
    queryKey: ['production-order-line-history', plantId, itemCode, plannedStartFrom],
    enabled: plantId !== null && itemCode !== undefined,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<LineHistory[]> => {
      // itemQ 는 코드·이름 부분 일치라 orderLines 가 itemId 로 다시 거른다
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: {
              query: {
                plantId: plantId ?? 0,
                itemQ: itemCode ?? '',
                plannedStartFrom,
                plannedStartTo,
                sort: 'plannedStartAt,desc',
                page,
                size,
              },
            },
            signal,
          }),
        ),
      );
      return items;
    },
  });

  return {
    lines: orderLines(lines, itemId, history.data, equipments.data),
    /** 순서가 바뀐 때를 알린다 */
    version: `${String(history.dataUpdatedAt)}|${String(equipments.dataUpdatedAt)}`,
  };
};

export const lineSelectOptions = (
  lines: readonly PlanLine[],
  labelOf: (line: PlanLine) => string = (line) => line.name,
) => {
  const optionsOf = (picked: readonly PlanLine[]) =>
    picked.map((line) => ({ value: String(line.id), label: labelOf(line) }));
  const recommended = lines.filter((line) => line.recommended);
  if (recommended.length === 0) return optionsOf(lines);
  const others = lines.filter((line) => !line.recommended);
  return [
    { label: t.recommendedLines, options: optionsOf(recommended) },
    ...(others.length === 0 ? [] : [{ label: t.otherLines, options: optionsOf(others) }]),
  ];
};
