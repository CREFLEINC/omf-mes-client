import { describe, expect, it } from 'vitest';

import type { PendingLot } from './direct';
import {
  boxesOf,
  countsBoxes,
  dividesQty,
  entryOf,
  initialModeOf,
  initialTextOf,
  lotAfter,
  partlyPutAway,
  remainingBoxesOf,
  switchedTextOf,
} from './putaway-entry';

const boxed = { qty: 10000, boxCount: 20, qtyPerBox: 500 };
const loose = { qty: 300, boxCount: null, qtyPerBox: null };

const lot = (over: Partial<PendingLot> = {}): PendingLot => ({
  lotId: 1,
  lotNo: 'ITEM-1|10000|261229|SUP|0001',
  itemId: 10,
  itemCode: 'ITEM-1',
  itemName: 'SCREW',
  qty: 10000,
  uomCode: 'EA',
  lotStatusCode: 'NORMAL',
  shortageQty: 0,
  shortageDate: null,
  ...over,
});

describe('남은 박스 수', () => {
  it('박스당 수량이 있어야 박스로 센다', () => {
    expect(countsBoxes(boxed)).toBe(true);
    expect(countsBoxes(loose)).toBe(false);
    expect(countsBoxes({ qty: 100, boxCount: 2, qtyPerBox: 0 })).toBe(false);
  });

  it('서버가 준 박스 수를 쓰고 없으면 남은 양을 박스당 수량으로 올림한다', () => {
    expect(remainingBoxesOf(boxed)).toBe(20);
    expect(remainingBoxesOf({ qty: 4100, qtyPerBox: 500 })).toBe(9);
    expect(remainingBoxesOf(loose)).toBeNull();
  });

  it('덜 찬 박스도 하나로 센다', () => {
    expect(boxesOf(4000, boxed)).toBe(8);
    expect(boxesOf(4001, boxed)).toBe(9);
    expect(boxesOf(0.3, { qty: 1, qtyPerBox: 0.1 })).toBe(3);
  });
});

describe('처음 값', () => {
  it('박스당 수량이 있으면 남은 박스 수로, 없으면 남은 수량으로 시작한다', () => {
    expect(initialModeOf(boxed)).toBe('BOX');
    expect(initialTextOf(boxed, 'BOX')).toBe('20');
    expect(initialModeOf(loose)).toBe('QTY');
    expect(initialTextOf(loose, 'QTY')).toBe('300');
  });
});

describe('박스 수로 입력', () => {
  it('남은 박스를 모두 넣으면 남은 수량 전체이고 잔량이 없다', () => {
    expect(entryOf(boxed, 'BOX', '20')).toEqual({
      valid: true,
      fault: null,
      qty: 10000,
      boxCount: 20,
      rest: null,
    });
  });

  it('일부만 넣으면 박스 수에 박스당 수량을 곱하고 잔량을 낸다', () => {
    expect(entryOf(boxed, 'BOX', '12')).toEqual({
      valid: true,
      fault: null,
      qty: 6000,
      boxCount: 12,
      rest: { qty: 4000, boxes: 8 },
    });
  });

  it('마지막 박스가 덜 찼으면 전부 넣을 때 남은 수량 그대로다', () => {
    const short = { qty: 9800, boxCount: 20, qtyPerBox: 500 };

    expect(entryOf(short, 'BOX', '20').qty).toBe(9800);
    expect(entryOf(short, 'BOX', '19')).toMatchObject({
      qty: 9500,
      rest: { qty: 300, boxes: 1 },
    });
  });

  it('남은 박스 수보다 많으면 받지 않는다', () => {
    expect(entryOf(boxed, 'BOX', '21')).toMatchObject({ valid: false, fault: 'tooMany' });
  });

  it('0, 소수, 빈 값, 글자는 받지 않는다', () => {
    for (const text of ['0', '1.5', '', ' ', 'a', '-1']) {
      expect(entryOf(boxed, 'BOX', text)).toMatchObject({ valid: false, fault: 'invalid' });
    }
  });
});

describe('수량으로 입력', () => {
  it('남은 수량 이하의 수량을 받고 박스 수는 올림해 보인다', () => {
    expect(entryOf(boxed, 'QTY', '6100')).toEqual({
      valid: true,
      fault: null,
      qty: 6100,
      boxCount: 13,
      rest: { qty: 3900, boxes: 8 },
    });
  });

  it('박스당 수량이 없으면 박스 수 없이 수량만 낸다', () => {
    expect(entryOf(loose, 'QTY', '120')).toEqual({
      valid: true,
      fault: null,
      qty: 120,
      boxCount: null,
      rest: { qty: 180, boxes: null },
    });
    expect(entryOf(loose, 'QTY', '300').rest).toBeNull();
  });

  it('소수 수량의 오차를 남기지 않는다', () => {
    expect(entryOf({ qty: 0.3, qtyPerBox: null }, 'QTY', '0.1').rest).toEqual({
      qty: 0.2,
      boxes: null,
    });
  });

  it('남은 수량보다 많거나 0 이하면 받지 않는다', () => {
    expect(entryOf(loose, 'QTY', '301')).toMatchObject({ valid: false, fault: 'tooMany' });
    expect(entryOf(loose, 'QTY', '0')).toMatchObject({ valid: false, fault: 'invalid' });
    expect(entryOf(loose, 'QTY', '')).toMatchObject({ valid: false, fault: 'invalid' });
  });

  it('박스당 수량이 없는 LOT 은 박스 수 입력을 받지 않는다', () => {
    expect(entryOf(loose, 'BOX', '1')).toMatchObject({ valid: false, fault: 'invalid' });
  });
});

describe('입력 방식 바꾸기', () => {
  it('적어 둔 값을 다른 단위로 옮긴다', () => {
    expect(switchedTextOf(boxed, 'BOX', '12')).toBe('6000');
    expect(switchedTextOf(boxed, 'QTY', '6100')).toBe('13');
  });

  it('틀린 값이면 바꾼 단위의 처음 값으로 돌아간다', () => {
    expect(switchedTextOf(boxed, 'BOX', '99')).toBe('10000');
    expect(switchedTextOf(boxed, 'QTY', '')).toBe('20');
  });
});

describe('LOT 상태', () => {
  it('박스마다 번호를 매긴 LOT 은 수량을 나누지 않는다', () => {
    expect(dividesQty({})).toBe(true);
    expect(dividesQty({ lotUnitCode: 'LOT' })).toBe(true);
    expect(dividesQty({ lotUnitCode: 'BOX' })).toBe(false);
    expect(dividesQty({ lotUnitCode: 'SPLIT' })).toBe(false);
  });

  it('적치한 자리가 있거나 남은 양이 LOT 수량보다 적으면 일부 적치한 LOT 이다', () => {
    expect(partlyPutAway({ qty: 10000 })).toBe(false);
    expect(partlyPutAway({ qty: 10000, lotQty: 10000, putAways: [] })).toBe(false);
    expect(partlyPutAway({ qty: 4000, lotQty: 10000 })).toBe(true);
    expect(
      partlyPutAway({
        qty: 4000,
        putAways: [
          {
            goodsReceiptId: 1,
            warehouseName: 'WH',
            locationCode: 'A1',
            locationPath: 'WH › A1',
            qty: 6000,
            receiptDatetime: '2026-12-29T01:00:00.000Z',
          },
        ],
      }),
    ).toBe(true);
  });

  it('적치한 뒤 남은 양과 박스 수를 고친다', () => {
    expect(lotAfter(lot({ boxCount: 20, qtyPerBox: 500 }), 4000)).toMatchObject({
      qty: 4000,
      boxCount: 8,
    });
    expect(lotAfter(lot({ qty: 300 }), 180)).toMatchObject({ qty: 180 });
    expect(lotAfter(lot({ qty: 300 }), 180).boxCount).toBeUndefined();
  });
});
