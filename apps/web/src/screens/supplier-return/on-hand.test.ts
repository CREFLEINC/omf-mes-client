import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { goodsReceiptLine } from './fixtures';
import {
  checkQtyLimit,
  describeOnHand,
  toOnHand,
  type BalanceSource,
  type ItemBalance,
} from './on-hand';
import type { BalanceView } from './types';

const t = messages.supplierReturn;

const UOM_LABEL = 'SAMPLE-EA · 합성 단위 개';

const itemBalance = (overrides: Partial<ItemBalance> = {}): ItemBalance => ({
  itemId: 9301,
  entries: [],
  isLoading: false,
  isError: false,
  truncated: false,
  ...overrides,
});

const balanceSource = (items: ItemBalance[]): BalanceSource => ({
  items,
  isError: items.some((item) => item.isError),
  truncated: items.some((item) => item.truncated),
});

const entry = (overrides: Partial<BalanceView> = {}): BalanceView => ({
  lotId: 9601,
  locationId: 9801,
  onHandQty: 80,
  uomId: 9501,
  ...overrides,
});

const line = goodsReceiptLine();

describe('toOnHand — 창고+LOT 합계를 상한으로 만든다', () => {
  it('그 LOT의 줄 하나를 찾으면 그 수량이 상한이다', () => {
    expect(toOnHand(balanceSource([itemBalance({ entries: [entry()] })]), line)).toEqual({
      kind: 'known',
      qty: 80,
      uomId: 9501,
    });
  });

  it('같은 LOT의 여러 줄을 더한다', () => {
    const source = balanceSource([
      itemBalance({ entries: [entry({ onHandQty: 80 }), entry({ onHandQty: 40 })] }),
    ]);

    expect(toOnHand(source, line)).toEqual({ kind: 'known', qty: 120, uomId: 9501 });
  });

  it('다른 LOT의 줄은 더하지 않는다', () => {
    const source = balanceSource([
      itemBalance({ entries: [entry({ onHandQty: 80 }), entry({ lotId: 9602, onHandQty: 40 })] }),
    ]);

    expect(toOnHand(source, line)).toEqual({ kind: 'known', qty: 80, uomId: 9501 });
  });

  it('보유가 0인 줄도 확인한 값으로 읽는다', () => {
    const source = balanceSource([itemBalance({ entries: [entry({ onHandQty: 0 })] })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'known', qty: 0, uomId: 9501 });
  });

  it('보유가 음수여도 그대로 읽는다', () => {
    const source = balanceSource([itemBalance({ entries: [entry({ onHandQty: -5 })] })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'known', qty: -5, uomId: 9501 });
  });

  it('그 LOT의 줄이 없으면 확인하지 못함으로 낸다', () => {
    const source = balanceSource([itemBalance({ entries: [entry({ lotId: 9602 })] })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'unknown', reason: 'notFound' });
  });

  it('그 품목의 잔액이 한 줄도 없으면 확인하지 못함으로 낸다', () => {
    expect(toOnHand(balanceSource([itemBalance()]), line)).toEqual({
      kind: 'unknown',
      reason: 'notFound',
    });
  });

  it('목록이 잘렸으면 그 LOT을 찾았어도 확인하지 못함으로 낸다', () => {
    const source = balanceSource([itemBalance({ entries: [entry()], truncated: true })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'unknown', reason: 'truncated' });
  });

  it('잘렸고 받은 목록에 그 LOT이 없어도 잘림으로 낸다', () => {
    const source = balanceSource([
      itemBalance({ entries: [entry({ lotId: 9602 })], truncated: true }),
    ]);

    expect(toOnHand(source, line)).toEqual({ kind: 'unknown', reason: 'truncated' });
  });

  it('조회에 실패했으면 그 사유로 낸다', () => {
    const source = balanceSource([itemBalance({ isError: true })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'unknown', reason: 'failed' });
  });

  it('아직 오지 않았으면 불러오는 중으로 낸다', () => {
    const source = balanceSource([itemBalance({ isLoading: true })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'loading' });
  });

  it('그 품목의 조회 자체가 없으면 불러오는 중으로 낸다', () => {
    expect(toOnHand(balanceSource([]), line)).toEqual({ kind: 'loading' });
  });

  it('실패가 목록에 없음보다 앞선다', () => {
    const source = balanceSource([itemBalance({ isError: true, entries: [] })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'unknown', reason: 'failed' });
  });

  it('단위가 라인과 다르면 확인하지 못함으로 낸다', () => {
    const source = balanceSource([itemBalance({ entries: [entry({ uomId: 9599 })] })]);

    expect(toOnHand(source, line)).toEqual({ kind: 'unknown', reason: 'uomMismatch' });
  });

  it('여러 줄 중 하나만 단위가 달라도 확인하지 못함으로 낸다', () => {
    const source = balanceSource([
      itemBalance({ entries: [entry(), entry({ uomId: 9599, onHandQty: 40 })] }),
    ]);

    expect(toOnHand(source, line)).toEqual({ kind: 'unknown', reason: 'uomMismatch' });
  });

  it('다른 품목의 잔액을 쓰지 않는다', () => {
    const source = balanceSource([
      itemBalance({ itemId: 9302, entries: [entry({ onHandQty: 999 })] }),
      itemBalance({ itemId: 9301, entries: [entry({ onHandQty: 80 })] }),
    ]);

    expect(toOnHand(source, line)).toEqual({ kind: 'known', qty: 80, uomId: 9501 });
  });

  it('다른 품목의 실패가 이 줄의 상한을 지우지 않는다', () => {
    const source = balanceSource([
      itemBalance({ itemId: 9302, isError: true }),
      itemBalance({ itemId: 9301, entries: [entry()] }),
    ]);

    expect(toOnHand(source, line)).toEqual({ kind: 'known', qty: 80, uomId: 9501 });
  });
});

describe('checkQtyLimit — 확인한 줄에서만 막는다', () => {
  it('상한을 넘으면 사유와 함께 막는다', () => {
    expect(checkQtyLimit(81, { kind: 'known', qty: 80, uomId: 9501 })).toEqual({
      kind: 'over',
      message: t.errors.qtyOverOnHand(80),
    });
  });

  it('상한과 같은 값은 막지 않는다', () => {
    expect(checkQtyLimit(80, { kind: 'known', qty: 80, uomId: 9501 })).toEqual({ kind: 'within' });
  });

  it('상한보다 적으면 막지 않는다', () => {
    expect(checkQtyLimit(79.5, { kind: 'known', qty: 80, uomId: 9501 })).toEqual({
      kind: 'within',
    });
  });

  it('보유가 0이면 어떤 수량도 막는다', () => {
    expect(checkQtyLimit(0.1, { kind: 'known', qty: 0, uomId: 9501 })).toEqual({
      kind: 'over',
      message: t.errors.qtyOverOnHand(0),
    });
  });

  const eachUnmeasured: [string, Parameters<typeof checkQtyLimit>[1]][] = [
    ['목록에 없음', { kind: 'unknown', reason: 'notFound' }],
    ['잘림', { kind: 'unknown', reason: 'truncated' }],
    ['실패', { kind: 'unknown', reason: 'failed' }],
    ['단위 어긋남', { kind: 'unknown', reason: 'uomMismatch' }],
    ['아직 오지 않음', { kind: 'loading' }],
  ];

  it.each(eachUnmeasured)('%s이면 막지 않는다', (_name, onHand) => {
    expect(checkQtyLimit(999999, onHand)).toEqual({ kind: 'unmeasured' });
  });
});

describe('describeOnHand — 세 갈래를 서로 다른 글자로 낸다', () => {
  it('확인한 값에는 수량과 단위를 함께 낸다', () => {
    expect(describeOnHand({ kind: 'known', qty: 120, uomId: 9501 }, UOM_LABEL)).toBe(
      t.lineTable.onHandQtyPair(120, UOM_LABEL),
    );
  });

  it('아직 오지 않았으면 불러오는 중이라고 낸다', () => {
    expect(describeOnHand({ kind: 'loading' }, UOM_LABEL)).toBe(t.values.onHandLoading);
  });

  it('확인하지 못했으면 그렇게 낸다', () => {
    expect(describeOnHand({ kind: 'unknown', reason: 'notFound' }, UOM_LABEL)).toBe(
      t.values.onHandUnknown,
    );
  });

  it('이름 참조의 문구와 글자가 다르다', () => {
    expect(t.values.onHandUnknown).not.toBe(t.values.unknown);
    expect(t.values.onHandLoading).not.toBe(t.values.referenceLoading);
  });
});
