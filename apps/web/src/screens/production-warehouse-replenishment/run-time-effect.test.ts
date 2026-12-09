import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { ReplenishmentRun } from './api-types';
import {
  plantRunTimeNotice,
  runTimeEffect,
  scheduledRanAtToday,
  warehouseRunTimeNotice,
} from './run-time-effect';
import { RUNS, SETTINGS } from './test-fixtures';

const tc = messages.productionWarehouseReplenishment.runTimeConfirm;

/** 공장 시각 2026-11-05 10:00(UTC+7). RUNS 에는 그날 A(실패) · B(완료) 정해진 시각 실행이 있다. */
const NOW = new Date('2026-11-05T03:00:00Z');
const TODAY = '2026-11-05';
const [A, B] = SETTINGS.warehouses as [
  (typeof SETTINGS.warehouses)[number],
  (typeof SETTINGS.warehouses)[number],
];
const manualOnly: ReplenishmentRun[] = RUNS.map((run) => ({
  ...run,
  triggerCode: 'MANUAL',
  triggeredByUserName: '합성 사용자',
}));

describe('실행 시각 바꿈의 효과 — 서버 isDue 와 같은 규칙', () => {
  it('오늘 정해진 시각 실행이 돌았으면 시각과 상관없이 내일부터', () => {
    expect(runTimeEffect('01:00', '23:30', '10:00')).toBe('ranToday');
    expect(runTimeEffect('01:00', '05:00', '10:00')).toBe('ranToday');
  });

  it('안 돌았으면 지금 이전(같은 분 포함)은 곧바로, 뒤는 오늘 그 시각에', () => {
    expect(runTimeEffect(null, '10:00', '10:00')).toBe('runsSoon');
    expect(runTimeEffect(null, '09:30', '10:00')).toBe('runsSoon');
    expect(runTimeEffect(null, '10:30', '10:00')).toBe('later');
  });

  it('오늘 돈 것은 SCHEDULED 만 센다 — 지금 실행(MANUAL)은 하루 한 번과 상관없다', () => {
    expect(scheduledRanAtToday(B, RUNS, TODAY)).toBe('01:00');
    expect(scheduledRanAtToday(B, manualOnly, TODAY)).toBeNull();
    expect(scheduledRanAtToday(B, RUNS, '2026-11-06')).toBeNull();
    /* 기록을 받기 전엔 설정의 lastRun — SCHEDULED 일 때만. */
    expect(scheduledRanAtToday(B, undefined, TODAY)).toBe('01:00');
    expect(
      scheduledRanAtToday(
        { ...B, lastRun: { ...B.lastRun!, triggerCode: 'MANUAL', triggeredByUserName: '합성' } },
        undefined,
        TODAY,
      ),
    ).toBeNull();
  });

  it('창고 하나 — 오늘 실행한 시각을 공장 시각으로 적는다', () => {
    expect(warehouseRunTimeNotice(B, RUNS, '12:00', NOW)).toEqual({
      lines: [tc.ranToday('01:00', '12:00')],
      ranToday: true,
    });
    expect(warehouseRunTimeNotice(A, manualOnly, '08:00', NOW)).toEqual({
      lines: [tc.runsSoon('08:00', '10:00')],
      ranToday: false,
    });
    expect(warehouseRunTimeNotice(A, manualOnly, '12:00', NOW)).toBeNull();
  });

  it('공장 기본 — 창고 시각을 따로 정하지 않은 창고만 센다', () => {
    expect(plantRunTimeNotice(SETTINGS, RUNS, '02:30', NOW)).toEqual({
      lines: [tc.plantRanToday(1)],
      ranToday: false,
    });
    const fresh = {
      ...SETTINGS,
      warehouses: SETTINGS.warehouses.map((warehouse) => ({
        ...warehouse,
        runTime: null,
        lastRun: null,
      })),
    };
    expect(plantRunTimeNotice(fresh, [], '02:30', NOW)).toEqual({
      lines: [tc.plantRunsSoon(2, '10:00')],
      ranToday: false,
    });
    expect(plantRunTimeNotice(fresh, [], '23:00', NOW)).toBeNull();
  });
});
