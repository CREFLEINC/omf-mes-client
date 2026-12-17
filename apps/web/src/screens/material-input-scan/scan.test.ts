import { describe, expect, it } from 'vitest';

import { lot, mold } from './fixtures';
import {
  applyScan,
  EMPTY_SCAN_DRAFT,
  hasMaterial,
  isInputAllowedStatus,
  isShotCountExceeded,
  needsMoldScan,
  normalizeScanCode,
  toScannedMaterial,
  toScannedMold,
  type ScanDraft,
} from './scan';

describe('normalizeScanCode', () => {
  it('앞뒤 공백을 턴다', () => {
    expect(normalizeScanCode('  SAMPLE-LOT-0001  ')).toBe('SAMPLE-LOT-0001');
  });

  it('스캐너가 붙인 개행을 턴다', () => {
    expect(normalizeScanCode('SAMPLE-LOT-0001\r\n')).toBe('SAMPLE-LOT-0001');
  });

  it.each(['', '   ', '\n'])('쓸 수 없는 값(%j)은 null이다', (raw) => {
    expect(normalizeScanCode(raw)).toBeNull();
  });
});

describe('toScannedMaterial', () => {
  it('계약 응답을 담을 수 있는 모양으로 옮긴다', () => {
    expect(toScannedMaterial(lot())).toMatchObject({
      lotId: 7301,
      lotNo: 'SAMPLE-LOT-0001',
      itemId: 7201,
      uomId: 7401,
      statusCode: 'NORMAL',
      isHeld: false,
    });
  });

  it('보류 표시가 없으면 보류가 아니다', () => {
    expect(toScannedMaterial(lot({ held: undefined })).isHeld).toBe(false);
  });

  it('보류 표시가 있으면 그대로 옮긴다', () => {
    expect(toScannedMaterial(lot({ held: true })).isHeld).toBe(true);
  });

  it('US2-1 반제품 LOT 은 생산 공정·실적·남은 수량을 옮기고, 아닌 LOT 은 null 이다', () => {
    const now = new Date('2026-11-25T01:02:03.000Z');

    expect(toScannedMaterial(lot(), now).wip).toBeNull();
    expect(
      toScannedMaterial(
        lot({
          lotTypeCode: 'WIP',
          producedOperation: {
            workOrderId: 7800,
            operationSeq: 20,
            processCode: 'SAMPLE-P20',
            processName: '조립',
          },
          wipProducedQty: 100,
          wipRemainingQty: 40,
        }),
        now,
      ).wip,
    ).toEqual({
      operationSeq: 20,
      processName: '조립',
      producedQty: 100,
      remainingQty: 40,
      lookedUpAt: '2026-11-25T01:02:03.000Z',
    });
    expect(toScannedMaterial(lot({ lotTypeCode: 'WIP' }), now).wip).toMatchObject({
      operationSeq: null,
      producedQty: null,
      remainingQty: null,
    });
  });

  it('4M 변경품 기록을 옮기고, 없으면 null 이다', () => {
    expect(toScannedMaterial(lot()).fourMChange).toBeNull();
    expect(
      toScannedMaterial({
        ...lot(),
        fourMChange: { changeTypeCode: 'MATERIAL', remarks: '공급처 변경' },
      }).fourMChange,
    ).toEqual({ changeTypeCode: 'MATERIAL', remarks: '공급처 변경' });
  });
});

describe('toScannedMold', () => {
  it('적정 타수가 없으면 null로 옮긴다 — 0으로 채우지 않는다', () => {
    const scanned = toScannedMold(mold({ guaranteedShotCount: null, availableShotCount: null }));

    expect(scanned.guaranteedShotCount).toBeNull();
    expect(scanned.availableShotCount).toBeNull();
  });

  it('타발수를 그대로 옮긴다', () => {
    expect(toScannedMold(mold())).toMatchObject({
      moldId: 7601,
      moldCode: 'SAMPLE-MLD-01',
      currentShotCount: 12450,
      guaranteedShotCount: 50000,
      availableShotCount: 37550,
    });
  });
});

describe('isShotCountExceeded', () => {
  it('남은 타수가 있으면 넘지 않았다', () => {
    expect(isShotCountExceeded(toScannedMold(mold()))).toBe(false);
  });

  it('남은 타수가 0이면 넘은 것이다', () => {
    expect(isShotCountExceeded(toScannedMold(mold({ availableShotCount: 0 })))).toBe(true);
  });

  it('적정 타수가 없으면 넘었다고 말하지 않는다', () => {
    expect(
      isShotCountExceeded(
        toScannedMold(mold({ guaranteedShotCount: null, availableShotCount: null })),
      ),
    ).toBe(false);
  });
});

describe('needsMoldScan', () => {
  it('계획 금형이 없으면 스캔을 묻지 않는다', () => {
    expect(needsMoldScan({ previousMoldId: 7 })).toBe(false);
  });

  it('앞 작업 금형이 계획 금형과 같으면 그대로 걸려 있어 스캔을 묻지 않는다', () => {
    expect(needsMoldScan({ plannedMoldId: 7, previousMoldId: 7 })).toBe(false);
  });

  it('앞 작업 금형이 다르면 스캔을 묻는다', () => {
    expect(needsMoldScan({ plannedMoldId: 7, previousMoldId: 8 })).toBe(true);
  });

  it('앞 작업 금형을 모르면 스캔을 묻는다', () => {
    expect(needsMoldScan({ plannedMoldId: 7, previousMoldId: null })).toBe(true);
    expect(needsMoldScan({ plannedMoldId: 7 })).toBe(true);
  });
});

describe('applyScan', () => {
  const material = toScannedMaterial(lot());
  const scannedMold = toScannedMold(mold());

  it('자재는 쌓는다', () => {
    const next = applyScan(EMPTY_SCAN_DRAFT, {
      kind: 'material',
      code: 'SAMPLE-LOT-0001',
      material,
    });

    expect(next.materials).toHaveLength(1);
  });

  it('금형은 덮어쓴다', () => {
    const first = applyScan(EMPTY_SCAN_DRAFT, {
      kind: 'mold',
      code: 'SAMPLE-MLD-01',
      mold: scannedMold,
    });
    const second = applyScan(first, {
      kind: 'mold',
      code: 'SAMPLE-MLD-02',
      mold: toScannedMold(mold({ moldId: 7602, moldCode: 'SAMPLE-MLD-02' })),
    });

    expect(second.mold?.moldCode).toBe('SAMPLE-MLD-02');
  });

  it.each([
    { kind: 'duplicate', code: 'SAMPLE-LOT-0001', lotNo: 'SAMPLE-LOT-0001' } as const,
    { kind: 'ambiguous', count: 3 } as const,
    { kind: 'not-found', code: 'SAMPLE-X' } as const,
    {
      kind: 'blocked-status',
      code: 'SAMPLE-LOT-0002',
      lotNo: 'SAMPLE-LOT-0002',
      statusCode: 'INSPECTION_PENDING',
    } as const,
  ])('담기지 않는 결과($kind)는 후보를 바꾸지 않는다', (outcome) => {
    const before: ScanDraft = { materials: [material], mold: scannedMold };

    expect(applyScan(before, outcome)).toBe(before);
  });
});

describe('hasMaterial', () => {
  it('담긴 LOT을 번호가 아니라 식별자로 찾는다', () => {
    const draft: ScanDraft = { materials: [toScannedMaterial(lot())], mold: null };

    expect(hasMaterial(draft, 7301)).toBe(true);
    expect(hasMaterial(draft, 7302)).toBe(false);
  });
});

describe('isInputAllowedStatus', () => {
  it('정상만 담을 수 있다', () => {
    expect(isInputAllowedStatus('NORMAL')).toBe(true);
    expect(isInputAllowedStatus(' NORMAL ')).toBe(true);
  });

  it.each(['DEFECTIVE', 'INSPECTION_PENDING', 'SCRAPPED'])('%s 는 담지 않는다', (statusCode) => {
    expect(isInputAllowedStatus(statusCode)).toBe(false);
  });

  it('⛔ 모르는 값과 빈 값을 「정상」으로 그리지 않는다', () => {
    expect(isInputAllowedStatus('SYN-UNKNOWN')).toBe(false);
    expect(isInputAllowedStatus('')).toBe(false);
  });
});
