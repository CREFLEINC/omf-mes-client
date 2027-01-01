// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest';

import { pendingInputsOf, writePendingInputsOf, type PendingInput } from './pending-input';

const ITEM: PendingInput = {
  workOrderId: 7801,
  material: {
    lotId: 7301,
    lotNo: 'SAMPLE-LOT-0001',
    itemId: 7201,
    uomId: 7401,
    statusCode: 'NORMAL',
    isHeld: false,
    fourMChange: null,
  },
  qty: '12',
};

describe('「등록 전」 저장소', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it('W/O마다 따로 바꾸고 지운다', () => {
    const other = { ...ITEM, workOrderId: 7802 };
    writePendingInputsOf(7802, [other]);
    writePendingInputsOf(7801, [{ ...ITEM, qty: '5' }]);
    expect(pendingInputsOf(7801)).toEqual([{ ...ITEM, qty: '5' }]);

    writePendingInputsOf(7801, []);
    expect(pendingInputsOf(7801)).toEqual([]);
    expect(pendingInputsOf(7802)).toEqual([other]);
  });

  it('모양이 깨진 항목은 버린다', () => {
    globalThis.localStorage.setItem(
      'omf-mes.material-input-scan.pending',
      JSON.stringify([{ workOrderId: 7801 }, ITEM]),
    );
    expect(pendingInputsOf(7801)).toEqual([ITEM]);
  });
});
