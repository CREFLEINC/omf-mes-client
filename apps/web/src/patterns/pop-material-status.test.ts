import { describe, expect, it } from 'vitest';

import { shortItemIds, unfinishedItemIds } from './pop-material-status';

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

describe('소요보다 적게 투입한 품목', () => {
  const need = (itemId: number, requiredQty: number | null) => ({ itemId, requiredQty, uomId: 1 });
  const input = (itemId: number, inputQty: number, uomId = 1) => ({ itemId, inputQty, uomId });

  it('투입 합이 소요보다 적거나 투입이 없는 품목을 센다', () => {
    expect([
      ...shortItemIds(
        [need(1, 20), need(2, 0.3), need(3, 5)],
        [input(1, 10), input(1, 5), input(2, 0.1), input(2, 0.2)],
      ),
    ]).toEqual([1, 3]);
  });

  it('소요의 여섯 자리 소수 끝수는 모자란 것으로 보지 않는다', () => {
    expect(shortItemIds([need(1, 83.333333)], [input(1, 83.333)]).size).toBe(0);
    expect(shortItemIds([need(1, 116.666667)], [input(1, 116.666)]).size).toBe(1);
  });

  it('소요를 모르거나 단위가 다르면 세지 않는다', () => {
    expect(shortItemIds([need(1, null), need(2, 20)], [input(2, 1, 9)]).size).toBe(0);
  });
});
