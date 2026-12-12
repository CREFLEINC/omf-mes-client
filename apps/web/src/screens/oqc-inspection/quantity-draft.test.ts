import { describe, expect, it } from 'vitest';

import {
  canConfirm,
  formatMicro,
  toMicro,
  toSendableNumber,
  toTotals,
  validateQuantities,
} from './quantity-draft';

describe('toTotals — 부동소수로 재면 조용히 틀리는 자리', () => {
  it.each([
    { accepted: '0.1', rejected: '0.2', inspected: 0.3, floatSum: 0.30000000000000004 },
    { accepted: '1.1', rejected: '2.2', inspected: 3.3, floatSum: 3.3000000000000003 },
  ])('$accepted + $rejected = $inspected 을 일치로 판정한다', (row) => {
    expect(Number(row.accepted) + Number(row.rejected)).toBe(row.floatSum);

    const totals = toTotals(
      { accepted: row.accepted, rejected: row.rejected, held: '' },
      row.inspected,
    );

    expect(totals.kind).toBe('counted');
    expect(totals.kind === 'counted' && totals.matches).toBe(true);
    expect(canConfirm(totals)).toBe(true);
  });

  it('소수 여섯 자리까지 정확히 센다', () => {
    const totals = toTotals(
      { accepted: '0.000001', rejected: '0.000002', held: '0.000003' },
      0.000006,
    );

    expect(totals.kind === 'counted' && totals.matches).toBe(true);
  });

  it('빈 칸은 0으로 읽는다 — 계약의 기본값이 0이다', () => {
    const totals = toTotals({ accepted: '500', rejected: '', held: '' }, 500);

    expect(totals.kind === 'counted' && totals.matches).toBe(true);
  });

  it('모자란 양·넘긴 양을 숫자로 남긴다 — 사용자가 다시 더하지 않게', () => {
    const short = toTotals({ accepted: '480', rejected: '15', held: '' }, 500);
    const over = toTotals({ accepted: '480', rejected: '15', held: '10' }, 500);

    expect(short.kind === 'counted' && formatMicro(short.remaining)).toBe('5');
    expect(over.kind === 'counted' && formatMicro(-over.remaining)).toBe('5');
  });

  it('한 칸이라도 수량이 아니면 uncountable 이고 「일치합니다」를 말하지 않는다', () => {
    const totals = toTotals({ accepted: 'abc', rejected: '500', held: '' }, 500);

    expect(totals.kind).toBe('uncountable');
    expect(canConfirm(totals)).toBe(false);
  });
});

describe('toMicro', () => {
  it('소수 일곱 자리는 자르지 않고 거절한다 — 조용히 버림하면 넣은 값과 저장되는 값이 달라진다', () => {
    expect(toMicro('1.0000001')).toBeNull();
    expect(toMicro('1.000001')).not.toBeNull();
  });

  it('음수·지수 표기는 수량이 아니다', () => {
    expect(toMicro('-1')).toBeNull();
    expect(toMicro('1e3')).toBeNull();
  });
});

describe('validateQuantities · toSendableNumber', () => {
  it('빈 칸은 잘못된 것이 아니다', () => {
    expect(validateQuantities({ accepted: '', rejected: ' ', held: '0' })).toEqual({
      accepted: false,
      rejected: false,
      held: false,
    });
  });

  it('보내는 값도 화면이 재는 자와 같은 자를 쓴다', () => {
    expect(toSendableNumber('')).toBe(0);
    expect(toSendableNumber('480.500000')).toBe(480.5);
  });
});
