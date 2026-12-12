import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { checkQtyLimit, describeOnHand, toOnHand, type BalanceSource } from './on-hand';
import {
  toBalanceView,
  type BalanceResponse,
  type BalanceView,
  type ReceiptLineView,
} from './types';

const t = messages.disposalIssue;

const ITEM = 9301;
const LOT = 9601;
const OTHER_LOT = 9602;
const UOM = 9801;
const OTHER_UOM = 9802;

const line = (overrides: Partial<ReceiptLineView> = {}): ReceiptLineView => ({
  goodsReceiptLineId: 9401,
  itemId: ITEM,
  lotId: LOT,
  receiptQty: 100,
  uomId: UOM,
  destinationLocationId: 9901,
  ...overrides,
});

const balance = (overrides: Partial<BalanceView> = {}): BalanceView => ({
  groupBy: 'LOT',
  lotId: LOT,
  onHandQty: 40,
  uomId: UOM,
  ...overrides,
});

const source = (overrides: Partial<BalanceSource['items'][number]> = {}): BalanceSource => {
  const item = {
    itemId: ITEM,
    entries: [balance()] as readonly BalanceView[],
    isLoading: false,
    isError: false,
    truncated: false,
    ...overrides,
  };

  return {
    items: [item],
    isError: item.isError,
    truncated: item.truncated,
  };
};

describe('toOnHand — 세 갈래', () => {
  it('그 LOT의 잔액을 찾으면 확인함이다', () => {
    expect(toOnHand(source(), line())).toEqual({ kind: 'known', qty: 40, uomId: UOM });
  });

  it('같은 LOT의 줄이 여럿이면 합친다', () => {
    const withTwo = source({
      entries: [balance({ onHandQty: 40 }), balance({ onHandQty: 2.5 })],
    });

    expect(toOnHand(withTwo, line())).toEqual({ kind: 'known', qty: 42.5, uomId: UOM });
  });

  it('그 품목의 조회가 없으면 불러오는 중이다', () => {
    expect(toOnHand({ items: [], isError: false, truncated: false }, line())).toEqual({
      kind: 'loading',
    });
  });

  it('그 품목의 조회가 진행 중이면 불러오는 중이다', () => {
    expect(toOnHand(source({ isLoading: true, entries: [] }), line())).toEqual({ kind: 'loading' });
  });

  it('실패는 미확인이고, 그 사유가 목록에 없음보다 앞선다', () => {
    expect(toOnHand(source({ isError: true, entries: [] }), line())).toEqual({
      kind: 'unknown',
      reason: 'failed',
    });
  });

  it('잘린 목록은 미확인이다 — 합계가 실제보다 적을 수 있다', () => {
    expect(toOnHand(source({ truncated: true }), line())).toEqual({
      kind: 'unknown',
      reason: 'truncated',
    });
  });

  it('그 LOT의 줄이 없으면 미확인이다', () => {
    expect(toOnHand(source({ entries: [balance({ lotId: OTHER_LOT })] }), line())).toEqual({
      kind: 'unknown',
      reason: 'notFound',
    });
  });

  it('단위가 다르면 미확인이다', () => {
    expect(toOnHand(source({ entries: [balance({ uomId: OTHER_UOM })] }), line())).toEqual({
      kind: 'unknown',
      reason: 'uomMismatch',
    });
  });

  it('보유가 0인 LOT은 미확인이 아니라 0으로 확인한 것이다', () => {
    expect(toOnHand(source({ entries: [balance({ onHandQty: 0 })] }), line())).toEqual({
      kind: 'known',
      qty: 0,
      uomId: UOM,
    });
  });

  it('축이 LOT이 아닌 줄은 상한으로 쓰지 않는다', () => {
    const itemAxis = source({
      entries: [{ groupBy: 'ITEM', lotId: LOT, onHandQty: 9999, uomId: UOM }],
    });

    expect(toOnHand(itemAxis, line())).toEqual({ kind: 'unknown', reason: 'notFound' });
  });

  it('다른 품목의 잔액을 섞지 않는다', () => {
    const twoItems: BalanceSource = {
      items: [
        {
          itemId: 9302,
          entries: [balance({ onHandQty: 999 })],
          isLoading: false,
          isError: false,
          truncated: false,
        },
        {
          itemId: ITEM,
          entries: [balance({ onHandQty: 40 })],
          isLoading: false,
          isError: false,
          truncated: false,
        },
      ],
      isError: false,
      truncated: false,
    };

    expect(toOnHand(twoItems, line())).toEqual({ kind: 'known', qty: 40, uomId: UOM });
  });
});

describe('상한은 보유 수량이다', () => {
  const response: BalanceResponse = {
    groupBy: 'LOT',
    itemId: ITEM,
    lotId: LOT,
    warehouseId: 9701,
    ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
    onHandQty: 100,
    reservedQty: 20,
    pickedQty: 5,
    blockedQty: 30,
    availableQty: 45,
    uomId: UOM,
  } as BalanceResponse;

  it('보유 100·가용 45인 응답에서 상한이 100이다', () => {
    const withResponse = source({ entries: [toBalanceView(response)] });

    expect(toOnHand(withResponse, line())).toEqual({ kind: 'known', qty: 100, uomId: UOM });
  });

  it('가용 수량인 45는 상한을 넘지 않은 것으로 판정된다', () => {
    const onHand = toOnHand(source({ entries: [toBalanceView(response)] }), line());

    expect(checkQtyLimit(46, onHand)).toEqual({ kind: 'within' });
    expect(checkQtyLimit(100, onHand)).toEqual({ kind: 'within' });
  });
});

describe('checkQtyLimit', () => {
  const known = toOnHand(source(), line());

  it('상한 정확히는 통과한다', () => {
    expect(checkQtyLimit(40, known)).toEqual({ kind: 'within' });
  });

  it('상한을 아주 조금만 넘어도 막는다', () => {
    expect(checkQtyLimit(40.001, known)).toEqual({
      kind: 'over',
      message: t.errors.qtyOverOnHand(40),
    });
  });

  it.each([
    ['불러오는 중', { kind: 'loading' as const }],
    ['미확인', { kind: 'unknown' as const, reason: 'failed' as const }],
  ])('%s인 줄은 재지 못한 것으로 낸다', (_name, onHand) => {
    expect(checkQtyLimit(9999, onHand)).toEqual({ kind: 'unmeasured' });
  });

  it('보유가 0으로 확인된 줄은 막는다', () => {
    const zero = toOnHand(source({ entries: [balance({ onHandQty: 0 })] }), line());

    expect(checkQtyLimit(1, zero)).toEqual({ kind: 'over', message: t.errors.qtyOverOnHand(0) });
  });
});

describe('describeOnHand', () => {
  it('세 갈래가 서로 다른 글자를 낸다', () => {
    expect(describeOnHand({ kind: 'known', qty: 40, uomId: UOM }, 'SAMPLE-UOM-EA')).toBe(
      t.lineTable.onHandQtyPair(40, 'SAMPLE-UOM-EA'),
    );
    expect(describeOnHand({ kind: 'loading' }, 'SAMPLE-UOM-EA')).toBe(t.values.onHandLoading);
    expect(describeOnHand({ kind: 'unknown', reason: 'notFound' }, 'SAMPLE-UOM-EA')).toBe(
      t.values.onHandUnknown,
    );
  });

  it.each(['failed', 'truncated', 'notFound', 'uomMismatch'] as const)(
    '미확인 사유 %s는 같은 글자를 낸다',
    (reason) => {
      expect(describeOnHand({ kind: 'unknown', reason }, 'SAMPLE-UOM-EA')).toBe(
        t.values.onHandUnknown,
      );
    },
  );

  it('이름 참조의 「알 수 없음」을 돌려쓰지 않는다', () => {
    expect(t.values.onHandUnknown).not.toBe(t.values.unknown);
  });
});
