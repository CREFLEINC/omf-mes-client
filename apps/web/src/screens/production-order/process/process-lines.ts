import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { localName } from '../../../patterns/master-name';
import { PLANT_UTC_OFFSET, plantToday } from '../../../patterns/plant-time';
import { runRequest } from '../../../patterns/request';
import { shiftPlanMonth } from './board-period';
import { useProcessTypeById } from './plan-shifts';
import type { PlanLine } from './plan-step';

const t = messages.erpWorkOrderFlow.process.plan.workspace;
const INJECTION_PROCESS_TYPE = 'MACHINING';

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

interface LineProcess {
  lineId: number;
  processId: number | null;
}

interface LineEquipment extends LineProcess {
  tonnage: number | null;
}

interface NamedLine {
  productionLineId: number;
  lineName: string;
  nameVi?: string | null;
}

const processLineIdsOf = (
  lineProcesses: readonly LineProcess[] | undefined,
  processIds: readonly number[],
): ProcessLineIds | undefined => {
  if (lineProcesses === undefined || processIds.length === 0) return undefined;
  const own = new Set<number>();
  const other = new Set<number>();
  for (const { lineId, processId } of lineProcesses)
    if (processId !== null) (processIds.includes(processId) ? own : other).add(lineId);
  return { own, other };
};

const withLineType = (
  lines: readonly PlanLine[],
  lineProcesses: readonly LineProcess[] | undefined,
  processTypes: ReadonlyMap<number, string> | undefined,
): readonly PlanLine[] => {
  if (lineProcesses === undefined || processTypes === undefined) return lines;
  const injectionLines = new Set(
    lineProcesses
      .filter(
        ({ processId }) =>
          processId !== null && processTypes.get(processId) === INJECTION_PROCESS_TYPE,
      )
      .map(({ lineId }) => lineId),
  );
  return lines.map((line) => ({
    ...line,
    type: injectionLines.has(line.id) ? 'injection' : 'assembly',
  }));
};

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

const useLineEquipments = (plantId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['equipments', 'line-equipments', plantId],
    enabled: plantId !== null,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<LineEquipment[]> => {
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { plantId: plantId ?? 0, page, size } },
            signal,
          }),
        ),
      );
      return items.flatMap(({ processId, productionLineId, tonnage }) =>
        productionLineId == null
          ? []
          : [{ lineId: productionLineId, processId: processId ?? null, tonnage: tonnage ?? null }],
      );
    },
  });
};

export const lineTonnageTexts = (
  equipments: readonly Pick<LineEquipment, 'lineId' | 'tonnage'>[],
): ReadonlyMap<number, string> => {
  const byLine = new Map<number, Set<number>>();
  for (const { lineId, tonnage } of equipments)
    if (tonnage !== null) byLine.set(lineId, (byLine.get(lineId) ?? new Set()).add(tonnage));
  return new Map(
    [...byLine].map(([lineId, values]) => [
      lineId,
      [...values]
        .sort((a, b) => a - b)
        .map((value) => `${String(value)}T`)
        .join('/'),
    ]),
  );
};

export const useLineNameOf = (plantId: number | null): ((line: NamedLine) => string) => {
  const { data } = useLineEquipments(plantId);
  const tonnages = useMemo(() => lineTonnageTexts(data ?? []), [data]);
  return useCallback(
    (line) => {
      const name = localName(line.lineName, line.nameVi);
      const tonnage = tonnages.get(line.productionLineId);
      return tonnage === undefined ? name : `${name} ${tonnage}`;
    },
    [tonnages],
  );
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
  const today = plantToday();
  const monthStart = (months: number) =>
    `${shiftPlanMonth(today, months)}T00:00:00${PLANT_UTC_OFFSET}`;
  const plannedStartFrom = monthStart(0);
  const plannedStartTo = monthStart(1);

  const processTypes = useProcessTypeById();
  const equipments = useLineEquipments(plantId);
  const history = useQuery({
    queryKey: ['production-order-line-history', plantId, itemId, plannedStartFrom],
    enabled: plantId !== null,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<LineHistory[]> => {
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: {
              query: {
                plantId: plantId ?? 0,
                itemId,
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
    lines: orderLines(
      withLineType(lines, equipments.data, processTypes.data),
      itemId,
      history.data,
      processLineIdsOf(equipments.data, ids),
    ),
    /** 순서가 바뀐 때를 알린다 */
    version: [
      ids.join(','),
      history.dataUpdatedAt,
      equipments.dataUpdatedAt,
      processTypes.dataUpdatedAt,
    ].join('|'),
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
