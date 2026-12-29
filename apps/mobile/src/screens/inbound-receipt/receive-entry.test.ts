import { describe, expect, it } from 'vitest';

import {
  candidateOfLabel,
  entryOf,
  initialModeOf,
  initialTextOf,
  labelBoxesOf,
  switchedTextOf,
  type ReceiveCandidate,
} from './receive-entry';

const boxed = (over: Partial<ReceiveCandidate> = {}): ReceiveCandidate => ({
  lotNo: 'SYN-CAP|6000|261229|SYN01|0001',
  itemCode: 'SYN-CAP',
  itemName: '합성 자재',
  uomCode: 'EA',
  labelQty: 6000,
  labelBoxCount: 20,
  qtyPerBox: 300,
  ...over,
});

describe('라벨에서 읽는 입하 대상', () => {
  it('자재 LOT 번호 형식이면 품목과 라벨 수량을 읽고 박스 정보는 비운다', () => {
    expect(candidateOfLabel('SYN-CAP|1000|261111|SYN01|0001')).toEqual({
      lotNo: 'SYN-CAP|1000|261111|SYN01|0001',
      itemCode: 'SYN-CAP',
      itemName: null,
      uomCode: '',
      labelQty: 1000,
      labelBoxCount: null,
      qtyPerBox: null,
    });
  });

  it('형식이 아니면 대상이 없다', () => {
    expect(candidateOfLabel('SYN-LABEL-0001')).toBeNull();
  });
});

describe('처음 입력 방식', () => {
  it('박스당 수량이 있으면 박스 수로 시작하고 라벨의 박스 수를 채운다', () => {
    expect(initialModeOf(boxed())).toBe('BOX');
    expect(initialTextOf(boxed(), 'BOX')).toBe('20');
  });

  it('박스당 수량이 없으면 수량으로 시작하고 라벨 수량을 채운다', () => {
    const plain = boxed({ qtyPerBox: null, labelBoxCount: null });

    expect(initialModeOf(plain)).toBe('QTY');
    expect(initialTextOf(plain, 'QTY')).toBe('6000');
  });

  it('라벨에 박스 수가 없으면 라벨 수량을 박스당 수량으로 나눠 올림한다', () => {
    expect(labelBoxesOf(boxed({ labelBoxCount: null, labelQty: 5900 }))).toBe(20);
  });
});

describe('박스 수로 입력', () => {
  it('라벨과 같은 박스 수면 라벨 수량 전체이고 보낼 칸이 없다', () => {
    expect(entryOf(boxed(), 'BOX', '20')).toEqual({
      valid: true,
      receivedQty: 6000,
      boxCount: 20,
      short: null,
      over: null,
      fields: {},
    });
  });

  it('적게 받으면 박스 수에 박스당 수량을 곱하고 부족한 박스와 수량을 낸다', () => {
    expect(entryOf(boxed(), 'BOX', '14')).toEqual({
      valid: true,
      receivedQty: 4200,
      boxCount: 14,
      short: { qty: 1800, boxes: 6 },
      over: null,
      fields: { receivedQty: 4200, boxCount: 14, qtyPerBox: 300 },
    });
  });

  it('많이 받으면 라벨 수량에 늘어난 박스만큼 더한다', () => {
    expect(entryOf(boxed({ labelQty: 5900 }), 'BOX', '22')).toEqual({
      valid: true,
      receivedQty: 6500,
      boxCount: 22,
      short: null,
      over: { qty: 600, boxes: 2 },
      fields: { receivedQty: 6500, boxCount: 22, qtyPerBox: 300 },
    });
  });

  it('마지막 박스가 덜 찬 라벨도 박스 수가 같으면 라벨 수량 그대로다', () => {
    expect(entryOf(boxed({ labelQty: 5900 }), 'BOX', '20').receivedQty).toBe(5900);
  });

  it('소수 박스당 수량도 오차 없이 곱한다', () => {
    expect(entryOf(boxed({ labelQty: 0.9, labelBoxCount: 3, qtyPerBox: 0.3 }), 'BOX', '1')).toEqual(
      expect.objectContaining({ receivedQty: 0.3, short: { qty: 0.6, boxes: 2 } }),
    );
  });

  it.each(['', '0', '1.5', 'abc'])('박스 수 %j 는 받지 않는다', (text) => {
    expect(entryOf(boxed(), 'BOX', text).valid).toBe(false);
  });
});

describe('수량으로 입력', () => {
  it('라벨 수량과 같으면 보낼 칸이 없다', () => {
    expect(entryOf(boxed(), 'QTY', '6000').fields).toEqual({});
  });

  it('다르면 받은 수량만 보내고 박스 수는 올림해 보여 준다', () => {
    expect(entryOf(boxed(), 'QTY', '4250')).toEqual({
      valid: true,
      receivedQty: 4250,
      boxCount: 15,
      short: { qty: 1750, boxes: null },
      over: null,
      fields: { receivedQty: 4250 },
    });
  });

  it('박스당 수량이 없으면 박스 수가 없다', () => {
    const plain = boxed({ qtyPerBox: null, labelBoxCount: null });

    expect(entryOf(plain, 'QTY', '6100')).toEqual({
      valid: true,
      receivedQty: 6100,
      boxCount: null,
      short: null,
      over: { qty: 100, boxes: null },
      fields: { receivedQty: 6100 },
    });
  });

  it.each(['', '0', '-1', '1.', 'abc'])('수량 %j 는 받지 않는다', (text) => {
    expect(entryOf(boxed(), 'QTY', text).valid).toBe(false);
  });
});

describe('입력 방식 바꾸기', () => {
  it('박스 수에서 수량으로 바꾸면 그 박스 수의 수량을 채운다', () => {
    expect(switchedTextOf(boxed(), 'BOX', '14')).toBe('4200');
  });

  it('수량에서 박스 수로 바꾸면 올림한 박스 수를 채운다', () => {
    expect(switchedTextOf(boxed(), 'QTY', '4250')).toBe('15');
  });

  it('틀린 값에서 바꾸면 라벨 값으로 채운다', () => {
    expect(switchedTextOf(boxed(), 'BOX', '')).toBe('6000');
    expect(switchedTextOf(boxed(), 'QTY', '')).toBe('20');
  });
});
