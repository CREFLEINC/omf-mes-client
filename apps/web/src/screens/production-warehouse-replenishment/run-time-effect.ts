import { messages } from '@omf-mes/i18n';

import { formatPlantClock, plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';
import type { ReplenishmentSettings } from './api-types';

const tc = messages.productionWarehouseReplenishment.runTimeConfirm;

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

/**
 * 새 실행 시각이 오늘 언제 효과를 내는가 — 서버 러너(`isDue`)와 같은 규칙이다.
 * 창고마다 하루 한 번(실행 기록이 성공 · 실패 모두 남으면 그날은 다시 돌지 않음), 1분마다 「지금 ≥ 실행 시각」을 본다.
 *
 * - `ranToday` — 오늘 이미 돌았다. 새 시각은 내일부터.
 * - `runsSoon` — 아직 안 돌았고 새 시각이 지금 이전이다. 저장하면 1분 안에 돈다.
 * - `later` — 오늘 새 시각에 돈다. 알릴 것 없음.
 */
export type RunTimeEffect = 'ranToday' | 'runsSoon' | 'later';

export const runTimeEffect = (
  warehouse: Pick<SettingsWarehouse, 'lastRun'>,
  nextTime: string,
  today: string,
  clock: string,
): RunTimeEffect => {
  if (warehouse.lastRun?.runDate === today) return 'ranToday';
  return clock >= nextTime ? 'runsSoon' : 'later';
};

/** 오늘 실행한 시각(`HH:MM`) — 끝난 시각이 없으면 그 창고의 실행 시각. */
const ranAtOf = (warehouse: SettingsWarehouse): string =>
  toPlantDateTimeParts(warehouse.lastRun?.finishedAt)?.time ?? warehouse.effectiveRunTime;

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
  nextTime: string,
  now: Date = new Date(),
): RunTimeNotice | null => {
  const { today, clock } = nowOf(now);
  const effect = runTimeEffect(warehouse, nextTime, today, clock);
  if (effect === 'ranToday')
    return { lines: [tc.ranToday(ranAtOf(warehouse), nextTime)], ranToday: true };
  if (effect === 'runsSoon') return { lines: [tc.runsSoon(nextTime, clock)], ranToday: false };
  return null;
};

/**
 * 공장 기본 시각을 바꿀 때 — 창고 시각을 따로 정하지 않은 창고만 영향을 받는다. 오늘 이미 돈 곳과 곧바로 돌 곳을 센다.
 * 둘 다 없으면 `null`.
 */
export const plantRunTimeNotice = (
  settings: ReplenishmentSettings,
  nextTime: string,
  now: Date = new Date(),
): RunTimeNotice | null => {
  const { today, clock } = nowOf(now);
  const following = settings.warehouses.filter((warehouse) => warehouse.runTime === null);
  const effects = following.map((warehouse) => runTimeEffect(warehouse, nextTime, today, clock));
  const ran = effects.filter((effect) => effect === 'ranToday').length;
  const soon = effects.filter((effect) => effect === 'runsSoon').length;
  const lines = [
    ...(ran > 0 ? [tc.plantRanToday(ran)] : []),
    ...(soon > 0 ? [tc.plantRunsSoon(soon, clock)] : []),
  ];
  /* 공장 기본은 여러 창고라 [저장 후 지금 실행]을 두지 않는다. */
  return lines.length === 0 ? null : { lines, ranToday: false };
};
