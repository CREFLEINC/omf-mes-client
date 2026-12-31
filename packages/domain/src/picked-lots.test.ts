import { describe, expect, it } from 'vitest';

import { openPickedLotsOf, scanPickedLotOf } from './picked-lots';

const lot = (lotId: number, issuedQty = 0) => ({
  lotId,
  lotNo: `BOX-S${String(lotId)}`,
  qty: 25,
  issuedQty,
  splitFromLot: { lotNo: 'BOX' },
});
const lines = [{ pickingLineId: 41, pickedLots: [lot(1), lot(2, 25), lot(3, 5)] }];
const open = openPickedLotsOf(lines);

describe('집은 LOT', () => {
  it('남은 양이 있고 전송 대기가 아닌 LOT만 남은 양으로 낸다', () => {
    expect(open.map(({ key, qty }) => [key, qty])).toEqual([
      ['41:1', 25],
      ['41:3', 20],
    ]);
    expect(openPickedLotsOf(lines, new Set(['41:1'])).map(({ key }) => key)).toEqual(['41:3']);
  });

  it('스캔한 번호를 확인, 재확인, 출고됨, 나눈 박스, 없음으로 가른다', () => {
    const scanned = new Set(['41:3']);
    const kindOf = (code: string) => scanPickedLotOf(code, lines, open, scanned).kind;

    expect(['BOX-S1', 'BOX-S3', 'BOX-S2', 'BOX', 'NONE'].map(kindOf)).toEqual([
      'ok',
      'again',
      'issued',
      'box',
      'other',
    ]);
  });

  it('같은 LOT이 여러 줄에 있으면 함께 확인한다', () => {
    const twice = [...lines, { pickingLineId: 42, pickedLots: [lot(1)] }];

    expect(scanPickedLotOf('BOX-S1', twice, openPickedLotsOf(twice), new Set())).toMatchObject({
      kind: 'ok',
      bags: [{ key: '41:1' }, { key: '42:1' }],
    });
  });
});
