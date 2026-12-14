import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { toConfirmBlockedReason, type ConfirmGateInput } from './confirm-gate';
import { toTotals } from './quantity-draft';

const t = messages.pqcInspection.result;

const OPEN: ConfirmGateInput = {
  isConfirmed: false,
  canInputInspection: true,
  totals: toTotals({ accepted: '30', rejected: '0', held: '0' }, 30),
  judgment: 'ACCEPTED',
  isAllJudged: true,
};

describe('toConfirmBlockedReason — 막힌 사유를 하나로 좁힌다', () => {
  it('전부 갖춰지면 막지 않는다', () => {
    expect(toConfirmBlockedReason(OPEN)).toBeNull();
  });

  it('이미 확정된 회차는 막고, 사유가 «재검사 회차»를 가리킨다', () => {
    expect(toConfirmBlockedReason({ ...OPEN, isConfirmed: true })).toBe(t.confirmed);
  });

  it('확정됨이 단말 권한보다 먼저 나온다', () => {
    expect(toConfirmBlockedReason({ ...OPEN, isConfirmed: true, canInputInspection: false })).toBe(
      t.confirmed,
    );
  });

  it('단말에 검사 입력 권한이 없으면 막고, 사유가 «권한»을 가리킨다', () => {
    expect(toConfirmBlockedReason({ ...OPEN, canInputInspection: false })).toBe(
      t.confirmBlockedByTerminal,
    );
  });

  it('권한이 없으면 다른 사유보다 «먼저» 나온다', () => {
    const blocked = toConfirmBlockedReason({
      ...OPEN,
      canInputInspection: false,
      judgment: '',
      isAllJudged: false,
      totals: toTotals({ accepted: '1', rejected: '0', held: '0' }, 30),
    });

    expect(blocked).toBe(t.confirmBlockedByTerminal);
  });

  it('합계가 맞지 않으면 수량을 가리킨다', () => {
    const totals = toTotals({ accepted: '28', rejected: '0', held: '0' }, 30);

    expect(toConfirmBlockedReason({ ...OPEN, totals })).toBe(t.confirmBlockedByTotals);
  });

  it('셀 수 없으면 막는다', () => {
    const totals = toTotals({ accepted: 'abc', rejected: '0', held: '0' }, 30);

    expect(toConfirmBlockedReason({ ...OPEN, totals })).toBe(t.confirmBlockedByTotals);
  });

  it('종합 판정을 고르지 않았으면 판정을 가리킨다', () => {
    expect(toConfirmBlockedReason({ ...OPEN, judgment: '' })).toBe(t.confirmBlockedByJudgment);
  });

  it('판정하지 않은 검사 항목이 남았으면 항목을 가리킨다', () => {
    expect(toConfirmBlockedReason({ ...OPEN, isAllJudged: false })).toBe(t.confirmBlockedByItems);
  });

  it('사유가 서로 다른 문장이다', () => {
    const reasons = [
      toConfirmBlockedReason({ ...OPEN, canInputInspection: false }),
      toConfirmBlockedReason({
        ...OPEN,
        totals: toTotals({ accepted: '1', rejected: '0', held: '0' }, 30),
      }),
      toConfirmBlockedReason({ ...OPEN, judgment: '' }),
      toConfirmBlockedReason({ ...OPEN, isAllJudged: false }),
    ];

    expect(new Set(reasons).size).toBe(reasons.length);
  });

  it('#493 항목이 덜 판정돼도 검사 건에 첨부 파일이 있으면 막지 않는다', () => {
    expect(toConfirmBlockedReason({ ...OPEN, isAllJudged: false, hasFile: true })).toBeNull();
    expect(toConfirmBlockedReason({ ...OPEN, isAllJudged: false, hasFile: false })).toBe(
      t.confirmBlockedByItems,
    );
  });

  it('#493 첨부 파일이 있어도 종합 판정 · 수량은 그대로 본다', () => {
    expect(
      toConfirmBlockedReason({ ...OPEN, isAllJudged: false, hasFile: true, judgment: '' }),
    ).toBe(t.confirmBlockedByJudgment);
  });
});
