import { messages } from '@omf-mes/i18n';

import { formatPlantClock, plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';
import type { ReplenishmentRun, ReplenishmentSettings } from './api-types';

const tc = messages.productionWarehouseReplenishment.runTimeConfirm;

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

export type RunTimeEffect = 'ranToday' | 'runsSoon' | 'later';

export const runTimeEffect = (
  scheduledRanAt: string | null,
  nextTime: string,
  clock: string,
): RunTimeEffect => {
  if (scheduledRanAt !== null) return 'ranToday';
  return clock >= nextTime ? 'runsSoon' : 'later';
};

export const scheduledRanAtToday = (
  warehouse: Pick<SettingsWarehouse, 'warehouseId' | 'lastRun' | 'effectiveRunTime'>,
  runs: readonly ReplenishmentRun[] | undefined,
  today: string,
): string | null => {
  const timeOf = (finishedAt: string | null): string =>
    toPlantDateTimeParts(finishedAt)?.time ?? warehouse.effectiveRunTime;
  if (runs !== undefined) {
    const run = runs.find(
      (row) =>
        row.productionWarehouseId === warehouse.warehouseId &&
        row.runDate === today &&
        row.triggerCode === 'SCHEDULED',
    );
    return run === undefined ? null : timeOf(run.finishedAt);
  }
  const last = warehouse.lastRun;
  return last !== null && last.runDate === today && last.triggerCode === 'SCHEDULED'
    ? timeOf(last.finishedAt)
    : null;
};

const nowOf = (now: Date): { today: string; clock: string } => ({
  today: plantToday(now),
  clock: formatPlantClock(now).slice(0, 5),
});

export interface RunTimeNotice {
  lines: string[];
  ranToday: boolean;
}

export const warehouseRunTimeNotice = (
  warehouse: SettingsWarehouse,
  runs: readonly ReplenishmentRun[] | undefined,
  nextTime: string,
  now: Date = new Date(),
): RunTimeNotice | null => {
  const { today, clock } = nowOf(now);
  const ranAt = scheduledRanAtToday(warehouse, runs, today);
  const effect = runTimeEffect(ranAt, nextTime, clock);
  if (effect === 'ranToday' && ranAt !== null)
    return { lines: [tc.ranToday(ranAt, nextTime)], ranToday: true };
  if (effect === 'runsSoon') return { lines: [tc.runsSoon(nextTime, clock)], ranToday: false };
  return null;
};

export const plantRunTimeNotice = (
  settings: ReplenishmentSettings,
  runs: readonly ReplenishmentRun[] | undefined,
  nextTime: string,
  now: Date = new Date(),
): RunTimeNotice | null => {
  const { today, clock } = nowOf(now);
  const following = settings.warehouses.filter((warehouse) => warehouse.runTime === null);
  const effects = following.map((warehouse) =>
    runTimeEffect(scheduledRanAtToday(warehouse, runs, today), nextTime, clock),
  );
  const ran = effects.filter((effect) => effect === 'ranToday').length;
  const soon = effects.filter((effect) => effect === 'runsSoon').length;
  const lines = [
    ...(ran > 0 ? [tc.plantRanToday(ran)] : []),
    ...(soon > 0 ? [tc.plantRunsSoon(soon, clock)] : []),
  ];
  return lines.length === 0 ? null : { lines, ranToday: false };
};
