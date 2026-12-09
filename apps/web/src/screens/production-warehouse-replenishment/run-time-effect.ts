import { messages } from '@omf-mes/i18n';

import { formatPlantClock, plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';
import type { ReplenishmentRun, ReplenishmentSettings } from './api-types';

const tc = messages.productionWarehouseReplenishment.runTimeConfirm;

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

/**
 * 새 실행 시각이 오늘 언제 효과를 내는가 — 서버 러너(`isDue`)와 같은 규칙이다.
 * 정해진 시각 실행(`SCHEDULED`)은 창고마다 하루 한 번(성공 · 실패 모두 남으면 그날은 다시 돌지 않음), 1분마다
 * 「지금 ≥ 실행 시각」을 본다. 지금 실행(`MANUAL`)은 이 한 번과 상관없다.
 *
 * - `ranToday` — 오늘 정해진 시각 실행이 이미 돌았다. 새 시각은 내일부터.
 * - `runsSoon` — 아직 안 돌았고 새 시각이 지금 이전이다. 저장하면 1분 안에 돈다.
 * - `later` — 오늘 새 시각에 돈다. 알릴 것 없음.
 */
export type RunTimeEffect = 'ranToday' | 'runsSoon' | 'later';

export const runTimeEffect = (
  scheduledRanAt: string | null,
  nextTime: string,
  clock: string,
): RunTimeEffect => {
  if (scheduledRanAt !== null) return 'ranToday';
  return clock >= nextTime ? 'runsSoon' : 'later';
};

/**
 * 오늘 정해진 시각 실행이 돈 시각(`HH:MM`), 안 돌았으면 `null`. 실행 기록(최근 것)에서 찾고, 기록을 아직 못 받았으면
 * 설정의 `lastRun` 으로 본다 — `lastRun` 은 지금 실행도 포함한 가장 최근 실행이라 `SCHEDULED` 일 때만 쓴다.
 */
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
  /** 오늘 이미 돌아 새 시각이 내일부터다 — 확인 창에 [저장 후 지금 실행]을 함께 둔다. */
  ranToday: boolean;
}

/** 창고 하나의 시각을 바꿀 때 확인 창에 적을 말. 알릴 것이 없으면 `null` — 바로 저장한다. */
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

/**
 * 공장 기본 시각을 바꿀 때 — 창고 시각을 따로 정하지 않은 창고만 영향을 받는다. 오늘 이미 돈 곳과 곧바로 돌 곳을 센다.
 * 둘 다 없으면 `null`.
 */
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
  /* 공장 기본은 여러 창고라 [저장 후 지금 실행]을 두지 않는다. */
  return lines.length === 0 ? null : { lines, ranToday: false };
};
