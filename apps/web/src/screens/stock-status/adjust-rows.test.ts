import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  stepAdjustQty,
  checkRow,
  pinFirst,
  summarize,
  toAdjustBody,
  toAdjustRows,
  type AdjustRow,
} from './adjust-rows';

const t = messages.stockStatus.adjust;

const row = (overrides: Partial<AdjustRow> = {}): AdjustRow => ({
  key: '1:10:-',
  warehouseId: 5,
  warehouseName: '자재창고',
  locationId: 1,
  locationLabel: 'A-01',
  itemId: 10,
  itemCode: 'M-10',
  itemName: '볼트',
  lotId: null,
  lotNo: null,
  uomId: 3,
  onHand: 100,
  reserved: 0,
  picked: 0,
  blocked: 0,
  isAmbiguous: false,
  countLineId: null,
  ...overrides,
});

const balance = (overrides: Record<string, unknown> = {}) =>
  ({
    inventoryBalanceId: 1,
    itemId: 10,
    itemCode: 'M-10',
    itemName: '볼트',
    warehouseId: 5,
    warehouseName: '자재창고',
    locationId: 1,
    locationCode: 'A-01',
    lotId: 7,
    lotNo: 'L-7',
    uomId: 3,
    onHandQty: 50,
    reservedQty: 1,
    pickedQty: 2,
    blockedQty: 3,
    ...overrides,
  }) as unknown as Parameters<typeof toAdjustRows>[0][number];

describe('toAdjustRows — 잔액을 조정 줄로', () => {
  it('위치 · 품목 · LOT 하나가 한 줄이 된다', () => {
    const [only] = toAdjustRows([balance()]);

    expect(only).toMatchObject({
      key: '1:10:7',
      locationLabel: 'A-01',
      lotNo: 'L-7',
      onHand: 50,
      reserved: 1,
      picked: 2,
      blocked: 3,
      isAmbiguous: false,
    });
  });

  it('같은 자리가 두 줄로 오면 합치고 잠근다 — 서버가 「재고 차원이 둘 이상」으로 거절하는 자리다', () => {
    const rows = toAdjustRows([balance(), balance({ inventoryBalanceId: 2, onHandQty: 5 })]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ onHand: 55, isAmbiguous: true });
  });

  it('잔액 번호가 비어 오면(상태가 여럿) 잠근다', () => {
    expect(toAdjustRows([balance({ inventoryBalanceId: null })])[0]?.isAmbiguous).toBe(true);
  });

  it('위치가 없는 잔액은 조정 줄로 만들지 않는다', () => {
    expect(toAdjustRows([balance({ locationId: null })])).toEqual([]);
  });
});

describe('checkRow — 서버 전기 검사와 같은 규칙', () => {
  it('빈칸과 0은 전표에 넣지 않는다', () => {
    expect(checkRow(row(), '', true)).toEqual({ qty: null, after: null, error: null });
    expect(checkRow(row(), '0', true)).toEqual({ qty: null, after: 100, error: null });
  });

  it('숫자가 아니면 오류다', () => {
    expect(checkRow(row(), 'abc', true).error).toBe(t.errors.notNumber);
  });

  it('조정 후 수량을 계산한다', () => {
    expect(checkRow(row(), '-30', true)).toEqual({ qty: -30, after: 70, error: null });
    expect(checkRow(row(), '25', true)).toEqual({ qty: 25, after: 125, error: null });
  });

  it('조정 후가 예약 · 피킹 · 보류 합계보다 작으면 오류다', () => {
    const held = row({ reserved: 10, picked: 5, blocked: 5 });

    expect(checkRow(held, '-85', true).error).toBe(t.errors.belowProtected);
    expect(checkRow(held, '-80', true).error).toBeNull();
  });

  it('실사 차이 줄은 보류(IQC 대기 등)보다 적게 남겨도 된다 — 예약 · 피킹은 그대로 막는다(omf-all-around#451)', () => {
    /* A: 보유 490 전부 IQC 보류 → 실사 488. */
    const heldLot = row({ onHand: 490, blocked: 490, countLineId: 7 });
    expect(checkRow(heldLot, '-2', true).error).toBeNull();
    /* 손으로 넣는 줄은 종전대로 막는다. */
    expect(checkRow({ ...heldLot, countLineId: null }, '-2', true).error).toBe(
      t.errors.belowProtected,
    );
    /* 예약 · 피킹은 실사 줄이어도 막는다(서버도 막는다). */
    expect(checkRow(row({ onHand: 100, reserved: 99, countLineId: 7 }), '-2', true).error).toBe(
      t.errors.belowProtected,
    );
  });

  it('보호 수량보다 적은 잔액은 늘려도 그 수량에 못 미치면 오류다 — 부호와 관계없다', () => {
    expect(checkRow(row({ onHand: 5, reserved: 10 }), '2', true).error).toBe(
      t.errors.belowProtected,
    );
  });

  it('음수가 되면 품목이 음수 재고를 허용해야 한다', () => {
    expect(checkRow(row(), '-120', false).error).toBe(t.errors.negativeNotAllowed);
    expect(checkRow(row(), '-120', true)).toEqual({ qty: -120, after: -20, error: null });
  });

  it('음수 허용 여부를 아직 모르면 그 검사는 서버에 맡긴다', () => {
    expect(checkRow(row(), '-120', null).error).toBeNull();
  });

  it('보호 수량이 있으면 음수로 갈 수 없다', () => {
    expect(checkRow(row({ reserved: 1 }), '-120', true).error).toBe(t.errors.negativeWithProtected);
  });

  it('잔액을 모르는 줄은 수량만 싣고 미리 검사하지 않는다', () => {
    expect(checkRow(row({ onHand: null }), '-5', false)).toEqual({
      qty: -5,
      after: null,
      error: null,
    });
  });
});

describe('summarize · toAdjustBody', () => {
  const rows = [
    row(),
    row({ key: '2:10:7', locationId: 2, lotId: 7, countLineId: 99 }),
    row({ key: '3:10:-', locationId: 3 }),
  ];
  const checks = [
    checkRow(rows[0]!, '-10', true),
    checkRow(rows[1]!, '4', true),
    checkRow(rows[2]!, '', true),
  ];

  it('넣은 줄 · 감소 · 증가 합계를 센다', () => {
    expect(summarize(checks)).toEqual({ includedCount: 2, minus: 10, plus: 4, errorCount: 0 });
  });

  it('넣은 줄만 본문에 싣고 LOT · 실사 줄은 있을 때만 싣는다', () => {
    expect(
      toAdjustBody({
        reasonCode: 'COUNT_VARIANCE',
        sendToErp: true,
        inventoryCountId: 9001,
        rows,
        checks,
      }),
    ).toEqual({
      reasonCode: 'COUNT_VARIANCE',
      sendToErp: true,
      inventoryCountId: 9001,
      lines: [
        { locationId: 1, itemId: 10, uomId: 3, adjustmentQty: -10 },
        {
          locationId: 2,
          itemId: 10,
          uomId: 3,
          adjustmentQty: 4,
          lotId: 7,
          inventoryCountLineId: 99,
        },
      ],
    });
  });

  it('사유가 없거나 넣은 줄이 없으면 본문을 만들지 않는다', () => {
    expect(
      toAdjustBody({ reasonCode: ' ', sendToErp: true, inventoryCountId: null, rows, checks }),
    ).toBeNull();
    expect(
      toAdjustBody({
        reasonCode: 'X',
        sendToErp: false,
        inventoryCountId: null,
        rows,
        checks: rows.map((r) => checkRow(r, '', true)),
      }),
    ).toBeNull();
  });
});

describe('pinFirst', () => {
  it('누른 줄을 맨 위로 올리고 나머지 차례는 그대로 둔다', () => {
    const rows = [row({ key: 'a' }), row({ key: 'b' }), row({ key: 'c' })];

    expect(pinFirst(rows, (r) => r.key === 'b').map((r) => r.key)).toEqual(['b', 'a', 'c']);
  });
});

describe('stepAdjustQty — [−] · [+] 단추', () => {
  it('빈칸에서 시작하면 −1 · +1 이 된다', () => {
    expect(stepAdjustQty('', -1)).toBe('-1');
    expect(stepAdjustQty('', 1)).toBe('+1');
  });

  it('지금 값에서 1 을 빼고 더하며, 늘어나는 값에는 + 를 붙인다', () => {
    expect(stepAdjustQty('-10', -1)).toBe('-11');
    expect(stepAdjustQty('-10', 1)).toBe('-9');
    expect(stepAdjustQty('10', 1)).toBe('+11');
    expect(stepAdjustQty('+0.5', 1)).toBe('+1.5');
  });

  it('0 이 되면 빈칸으로 돌린다', () => {
    expect(stepAdjustQty('+1', -1)).toBe('');
    expect(stepAdjustQty('-1', 1)).toBe('');
  });

  it('못 읽은 값은 0 에서 시작한다', () => {
    expect(stepAdjustQty('abc', 1)).toBe('+1');
  });
});
