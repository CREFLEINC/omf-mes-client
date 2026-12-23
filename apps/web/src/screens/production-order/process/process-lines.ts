import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { PLANT_UTC_OFFSET, plantToday } from '../../../patterns/plant-time';
import { runRequest } from '../../../patterns/request';
import { shiftPlanMonth } from './board-period';
import type { PlanLine } from './plan-step';

const t = messages.erpWorkOrderFlow.process.plan.workspace;

const HISTORY_SIZE = 200;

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
 * 이번 달(1일 ~ 말일) W/O 가 있는 라인을 추천으로 앞에 두고 나머지를 뒤에 둔다 — 라인의 공정은 고정이 아니라서
 * 어떤 라인도 빼지 않는다(omf-all-around#529). 추천은 같은 품목 라인이 같은 공정 라인보다 앞이다.
 */
export const orderLines = (
  lines: readonly PlanLine[],
  itemId: number,
  history: readonly LineHistory[] = [],
  processLines: ProcessLineIds = { own: new Set(), other: new Set() },
): PlanLine[] => {
  const made = history.filter((work) => work.statusCode !== 'CANCELLED');
  const recent = [
    ...new Set(
      [
        ...made.filter((work) => work.itemId === itemId),
        ...made.filter((work) => work.itemId !== itemId),
      ].map((work) => work.productionLineId),
    ),
  ];
  const recommended = recent.flatMap((id) => {
    const line = lines.find((entry) => entry.id === id);
    return line === undefined ? [] : [{ ...line, recommended: true }];
  });
  const rankOf = (line: PlanLine) =>
    processLines.own.has(line.id) ? 0 : processLines.other.has(line.id) ? 2 : 1;
  return [
    ...recommended,
    ...lines.filter((line) => !recent.includes(line.id)).sort((a, b) => rankOf(a) - rankOf(b)),
  ];
};

/** W/O 의 품목·공정에 맞춰 순서를 정한 라인. 이력을 못 받아도 라인은 모두 보인다. */
export const useOrderedLines = (
  plantId: number | null,
  itemId: number,
  processIds: readonly number[],
  lines: readonly PlanLine[],
) => {
  const { client } = useApiClient();
  const ids = [...new Set(processIds)].sort((left, right) => left - right);
  const enabled = plantId !== null && ids.length > 0;
  const today = plantToday();
  const monthStart = (months: number) =>
    `${shiftPlanMonth(today, months)}T00:00:00${PLANT_UTC_OFFSET}`;
  const plannedStartFrom = monthStart(0);
  const plannedStartTo = monthStart(1);

  const equipments = useQuery({
    queryKey: ['production-order-process-lines', plantId, ids.join(',')],
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<ProcessLineIds> => {
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { plantId: plantId ?? 0, page, size } },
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
    queryKey: ['production-order-line-history', plantId, ids.join(','), plannedStartFrom],
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<LineHistory[]> => {
      const pages = await Promise.all(
        ids.map((processId) =>
          runRequest(() =>
            client.GET('/production/work-orders', {
              params: {
                query: {
                  plantId: plantId ?? 0,
                  processId,
                  plannedStartFrom,
                  plannedStartTo,
                  sort: 'plannedStartAt,desc',
                  page: 1,
                  size: HISTORY_SIZE,
                },
              },
            }),
          ),
        ),
      );
      return pages.flatMap((page) => page.items);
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
