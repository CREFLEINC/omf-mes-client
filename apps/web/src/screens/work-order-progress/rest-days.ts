import {
  type PlanningDay,
  type PlanningDayTarget,
  planningDayKey,
  usePlanningDays,
} from '../production-order/process/planning-working-days';
import { isRestDay } from '../production-order/process/segmented-distribution-model';

import type { WorkOrderRow } from './row-view';

export interface TimelineRestDays {
  headerDays: ReadonlySet<string>;
  lineDays: ReadonlyMap<string, ReadonlySet<string>>;
}

interface LinePlant {
  lineIdText: string;
  plantId: number;
}

export const toLinePlants = (
  rows: readonly Pick<WorkOrderRow, 'productionLineIdText'>[],
  plantOfLine: ReadonlyMap<string, number>,
): LinePlant[] => {
  const lineIdTexts = new Set(
    rows.flatMap((row) => (row.productionLineIdText === null ? [] : [row.productionLineIdText])),
  );

  return [...lineIdTexts].flatMap((lineIdText) => {
    const plantId = plantOfLine.get(lineIdText);
    return plantId === undefined ? [] : [{ lineIdText, plantId }];
  });
};

export const toRestDayTargets = (
  linePlants: readonly LinePlant[],
  days: readonly string[],
): PlanningDayTarget[] => {
  const from = days[0];
  const to = days[days.length - 1];
  if (from === undefined || to === undefined) return [];

  const plantIds = [...new Set(linePlants.map((line) => line.plantId))];

  return [
    ...plantIds.map((plantId) => ({ plantId, from, to })),
    ...linePlants.map(({ lineIdText, plantId }) => ({
      plantId,
      productionLineId: Number(lineIdText),
      from,
      to,
    })),
  ];
};

export const toTimelineRestDays = (
  linePlants: readonly LinePlant[],
  days: readonly string[],
  resolved: ReadonlyMap<string, PlanningDay>,
): TimelineRestDays => {
  const restDaysOf = (plantId: number, lineId: number | null): Set<string> =>
    new Set(
      days.filter((day) => isRestDay(day, resolved.get(planningDayKey(plantId, lineId, day)))),
    );

  const plantDays = [...new Set(linePlants.map((line) => line.plantId))].map((plantId) =>
    restDaysOf(plantId, null),
  );
  const [firstPlant, ...otherPlants] = plantDays;

  return {
    headerDays:
      firstPlant === undefined
        ? new Set()
        : new Set([...firstPlant].filter((day) => otherPlants.every((other) => other.has(day)))),
    lineDays: new Map(
      linePlants.map(({ lineIdText, plantId }) => [
        lineIdText,
        restDaysOf(plantId, Number(lineIdText)),
      ]),
    ),
  };
};

export const useTimelineRestDays = (
  rows: readonly Pick<WorkOrderRow, 'productionLineIdText'>[],
  days: readonly string[],
  plantOfLine: ReadonlyMap<string, number>,
): TimelineRestDays | undefined => {
  const linePlants = toLinePlants(rows, plantOfLine);
  const resolved = usePlanningDays(toRestDayTargets(linePlants, days));

  return resolved.data === undefined
    ? undefined
    : toTimelineRestDays(linePlants, days, resolved.data);
};
