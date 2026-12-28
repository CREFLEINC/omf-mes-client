import { describe, expect, it } from 'vitest';

import { holdEntry, isManualRelease, statusEntry } from './timeline';
import type { LotHoldEventView, LotStatusEventView } from './types';

const at = '2026-08-21T10:00:00+09:00';
const released = { lotHoldId: 7, eventTypeCode: 'RELEASED', occurredAt: at } as LotHoldEventView;
const moved = (transitionCode: string) =>
  statusEntry({ lotStatusHistoryId: 1, transitionCode, changedAt: at } as LotStatusEventView, [
    released,
  ]);
const hold = (releaseReasonCode: string | null, releasedAt: string | null = at) => ({
  lotHoldId: 7,
  reasonCode: 'DIMENSION_ABNORMAL',
  releasedBy: 1 as number | null,
  releasedAt,
  releaseReasonCode,
});

describe('isManualRelease', () => {
  it.each([
    ['직접 해제는 처분 사유를 골라도 직접 해제다', 'DISPOSITION_SCRAP', 'C7', true],
    ['불량으로 바꾼 해제도 직접 해제다', 'RETEST_FAIL', 'C8', true],
    ['재고 재등록이 닫은 보류는 재검사 사유여도 직접 해제가 아니다', 'RETEST_PASS', 'C20', false],
    ['처분이 닫은 보류는 직접 해제가 아니다', 'DISPOSITION_NORMAL', 'C19', false],
  ])('%s', (_name, reason, transitionCode, expected) => {
    expect(isManualRelease(hold(reason), [moved(transitionCode)])).toBe(expected);
  });

  it('LOT 상태가 바뀌지 않은 일부 해제는 해제 사유로 가른다', () => {
    expect(isManualRelease(hold('MANAGER_OVERRIDE'), [holdEntry(released)])).toBe(true);
    expect(isManualRelease(hold('STOCK_ADJUSTED'), [holdEntry(released)])).toBe(false);
  });

  it('처분·취소 사유를 고른 일부 해제도 직접 해제다', () => {
    for (const reason of ['DISPOSITION_NORMAL', 'DISPOSITION_SCRAP', 'REGISTRATION_CANCELLED'])
      expect(isManualRelease(hold(reason), [holdEntry(released)])).toBe(true);
  });

  it('처분이 닫은 수입검사 대기 보류와 작업자의 등록 취소는 직접 해제가 아니다', () => {
    expect(
      isManualRelease({ ...hold('DISPOSITION_SCRAP'), reasonCode: 'INCOMING_INSPECTION_WAIT' }, [
        holdEntry(released),
      ]),
    ).toBe(false);
    expect(
      isManualRelease({ ...hold('REGISTRATION_CANCELLED'), releasedBy: null }, [
        holdEntry(released),
      ]),
    ).toBe(false);
  });

  it('보류 중이면 직접 해제가 아니다', () => {
    expect(isManualRelease(hold(null, null), [])).toBe(false);
  });
});
