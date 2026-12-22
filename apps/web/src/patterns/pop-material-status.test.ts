import { describe, expect, it } from 'vitest';

import { unfinishedItemIds } from './pop-material-status';

const lot = (itemId: number, inputState: string, remainingQty = 10) => ({
  itemId,
  inputState,
  remainingQty,
});

describe('덜 투입한 품목', () => {
  it('투입하지 않은 LOT 이 남은 품목을 한 번씩만 센다', () => {
    expect([...unfinishedItemIds([lot(1, 'NONE'), lot(1, 'NONE'), lot(2, 'SCANNED')], [])]).toEqual(
      [1],
    );
  });

  it('잔량이 없는 LOT 과 관리자가 확인한 LOT 은 세지 않는다', () => {
    expect(
      unfinishedItemIds([lot(1, 'NONE', 0), lot(2, 'CONFIRMED'), lot(3, 'FILLED')], []).size,
    ).toBe(0);
  });

  it('출고 대기 자재가 있으면 투입한 품목도 덜 끝난 것으로 센다', () => {
    expect([...unfinishedItemIds([lot(1, 'SCANNED')], [{ itemId: 1 }, { itemId: 4 }])]).toEqual([
      1, 4,
    ]);
  });
});
