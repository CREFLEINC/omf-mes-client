import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { plantRunTimeNotice, runTimeEffect, warehouseRunTimeNotice } from './run-time-effect';
import { SETTINGS } from './test-fixtures';

const tc = messages.productionWarehouseReplenishment.runTimeConfirm;

/** 공장 시각 2026-11-05 10:00(UTC+7). */
const NOW = new Date('2026-11-05T03:00:00Z');
const [A, B] = SETTINGS.warehouses as [
  (typeof SETTINGS.warehouses)[number],
  (typeof SETTINGS.warehouses)[number],
];

describe('실행 시각 바꿈의 효과 — 서버 isDue 와 같은 규칙', () => {
  it('오늘 기록이 있으면 시각과 상관없이 내일부터', () => {
    expect(runTimeEffect(B, '23:30', '2026-11-05', '10:00')).toBe('ranToday');
    expect(runTimeEffect(B, '05:00', '2026-11-05', '10:00')).toBe('ranToday');
  });

  it('오늘 기록이 없으면 지금 이전(같은 분 포함)은 곧바로, 뒤는 오늘 그 시각에', () => {
    expect(runTimeEffect(A, '10:00', '2026-11-05', '10:00')).toBe('runsSoon');
    expect(runTimeEffect(A, '09:30', '2026-11-05', '10:00')).toBe('runsSoon');
    expect(runTimeEffect(A, '10:30', '2026-11-05', '10:00')).toBe('later');
    /* 어제 기록은 오늘과 상관없다. */
    expect(runTimeEffect(B, '10:30', '2026-11-06', '10:00')).toBe('later');
  });

  it('창고 하나 — 오늘 실행한 시각을 공장 시각으로 적는다', () => {
    expect(warehouseRunTimeNotice(B, '12:00', NOW)).toEqual({
      lines: [tc.ranToday('01:00', '12:00')],
      ranToday: true,
    });
    expect(warehouseRunTimeNotice(A, '08:00', NOW)).toEqual({
      lines: [tc.runsSoon('08:00', '10:00')],
      ranToday: false,
    });
    expect(warehouseRunTimeNotice(A, '12:00', NOW)).toBeNull();
  });

  it('공장 기본 — 창고 시각을 따로 정하지 않은 창고만 센다', () => {
    expect(plantRunTimeNotice(SETTINGS, '02:30', NOW)).toEqual({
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
    expect(plantRunTimeNotice(fresh, '02:30', NOW)).toEqual({
      lines: [tc.plantRunsSoon(2, '10:00')],
      ranToday: false,
    });
    expect(plantRunTimeNotice(fresh, '23:00', NOW)).toBeNull();
  });
});
